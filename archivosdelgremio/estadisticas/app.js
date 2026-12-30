/*
 * Estadísticas del Gremio · interfaz.
 *
 * - Cada sección se dibuja solo cuando se abre (y se vuelve a dibujar si
 *   cambian los filtros mientras está abierta).
 * - Los datos llegan por partes desde api.php y se reutilizan: abrir otra
 *   sección no vuelve a pedir lo que ya está cargado.
 * - Los filtros son globales: todas las secciones compatibles usan la
 *   misma lista de personajes y siempre se muestra cuántos cumplen.
 */
(function () {
    'use strict';
    const M = window.BonfyrMotor, G = window.BonfyrGraficos, E = window.EST || {};
    const $ = (s, r = document) => r.querySelector(s);
    const $$ = (s, r = document) => [...r.querySelectorAll(s)];
    const esc = G.esc, fmt = M.fmt, po = M.po;
    const AB = M.AB;
    const I = window.BonfyrIconos;

    const st = {
        altSoloActivos: true,
        ds: {}, promesas: {}, controles: {},
        filtros: M.filtrosVacios(),
        sec: 'panorama', sucio: new Set(),
        comparar: [], soloDif: false, mismoNivel: false,
        atributo: 'fue', habilidad: 'Percepción', vinculos: null, curiosidad: null,
        jugadorSel: null, jugadoresCmp: [],
    };
    const PARTES = {economia: 'eco', inventario: 'inv', misiones: 'mis', relaciones: 'rel', historia: 'hist', tiradas: 'tir'};
    const NECESITA = {
        panorama: ['misiones'], economia: ['economia'], inventario: ['inventario', 'economia'], misiones: ['misiones'], relaciones: ['relaciones'],
        jugadores: ['economia', 'misiones', 'inventario', 'tiradas'], historia: ['historia', 'economia', 'misiones'],
        comparador: ['economia', 'misiones', 'relaciones', 'inventario'], salon: ['economia', 'misiones', 'relaciones', 'inventario'],
        curiosidades: ['economia', 'misiones', 'relaciones'], atributos: ['tiradas'],
    };

    /* ---------------------------------------------------------- datos */
    async function cargar(parte) {
        const clave = parte === 'base' ? 'base' : PARTES[parte];
        if (st.ds[clave]) return st.ds[clave];
        if (st.promesas[parte]) return st.promesas[parte];
        const ctl = new AbortController();
        st.controles[parte] = ctl;
        st.promesas[parte] = fetch(`${E.api}?parte=${encodeURIComponent(parte)}`, {credentials: 'same-origin', signal: ctl.signal, headers: {Accept: 'application/json'}})
            .then(r => r.json())
            .then(j => {
                if (!j.ok) throw new Error(j.error || 'Error al cargar');
                st.ds[clave] = j.datos;
                return j.datos;
            })
            .catch(e => { if (e.name !== 'AbortError') console.warn('estadísticas', parte, e); st.ds[clave] = st.ds[clave] || null; return null; })
            .finally(() => { delete st.promesas[parte]; delete st.controles[parte]; });
        return st.promesas[parte];
    }
    let memo = {k: '', lista: [], ctx: null};
    function lista() {
        const k = JSON.stringify(st.filtros);
        if (memo.k !== k || !memo.lista.length && st.ds.base) { memo = {k, lista: M.filtrar(st.ds.base.personajes, st.filtros), ctx: null}; }
        return memo.lista;
    }
    function ctx() {
        lista();
        const claveDs = Object.keys(st.ds).filter(k => st.ds[k]).join(',');
        if (!memo.ctx || memo.ds !== claveDs) {
            memo.ctx = M.contexto({base: st.ds.base, eco: st.ds.eco, inv: st.ds.inv, mis: st.ds.mis, rel: st.ds.rel, hist: st.ds.hist}, memo.lista);
            memo.ds = claveDs;
        }
        return memo.ctx;
    }
    const porId = id => st.ds.base?.personajes.find(p => p.id === id);
    const jugador = id => st.ds.base?.jugadores.find(j => j.id === id);
    const nomJug = id => jugador(id)?.nombre || (id ? id : 'Sin dueño registrado');
    const urlPj = id => `${E.archivos}?character=${encodeURIComponent(id)}`;

    /* ---------------------------------------------------------- iconos */
    const icoClase = c => I.clase(c);
    const icoRaza = r => I.raza(r);
    /** Modo aventurero (por defecto: gráficos para mirar) o archivero (todo, con los números finos). */
    function aplicarModo(m) {
        st.modo = m === 'archivero' ? 'archivero' : 'aventurero';
        document.body.classList.toggle('modo-aventurero', st.modo === 'aventurero');
        document.body.classList.toggle('modo-archivero', st.modo === 'archivero');
        const b = $('#fModo');
        if (b) { b.setAttribute('aria-pressed', String(st.modo === 'archivero')); b.innerHTML = st.modo === 'archivero' ? I.svg('compas') + ' Modo archivero <small>(todos los números)</small>' : I.svg('mapa') + ' Modo aventurero <small>(ver también los números)</small>'; }
        try { localStorage.setItem('est-modo', st.modo); } catch (_) {}
    }
    /* ---------------------------------------------------------- piezas */
    function chip(p, extra = '') {
        if (!p) return '';
        return `<a class="est-pj" href="${esc(urlPj(p.id))}" title="${esc(p.nombre + (p.jugador ? ' · ' + nomJug(p.jugador) : ''))}">${p.mini ? `<img src="${esc(p.mini)}" alt="" loading="lazy" decoding="async">` : `<span class="est-pj-sin">${I.svg('linaje')}</span>`}<span>${esc(p.nombre)}</span>${extra ? `<small>${esc(extra)}</small>` : ''}</a>`;
    }
    function chips(ids, max = 12) {
        const ps = ids.map(porId).filter(Boolean);
        return `<div class="est-pjs">${ps.slice(0, max).map(p => chip(p)).join('')}${ps.length > max ? `<button type="button" class="est-mas-pj" data-cajon='${esc(JSON.stringify(ids))}'>+${ps.length - max} más</button>` : ''}</div>`;
    }
    /* faltanIds (opcional): los personajes que no entran en el cálculo; «faltan N» se vuelve un botón que los muestra. */
    function cob(n, total, que = 'personajes', faltanIds = null, faltanT = 'Les falta el dato') {
        if (total == null) return '';
        const p = total ? Math.round((n / total) * 100) : 0;
        const faltan = p < 100 ? (faltanIds && faltanIds.length
            ? ` · <button type="button" class="est-link est-cob-faltan" data-cajon='${esc(JSON.stringify(faltanIds))}' data-cajon-t="${esc(faltanT)}">faltan ${fmt(total - n, 0)}: ver cuáles</button>`
            : ` · faltan ${fmt(total - n, 0)}`) : '';
        return `<p class="est-cob${p < 50 ? ' baja' : ''}" title="Cobertura de la información"><span class="est-cob-barra"><i style="width:${p}%"></i></span><span>Calculado con <strong>${fmt(n, 0)}</strong> de ${fmt(total, 0)} ${esc(que)}${faltan}</span></p>`;
    }
    function tarjeta(titulo, cuerpo, o = {}) {
        return `<article class="est-card${o.ancha ? ' ancha' : ''}${o.avanzado ? ' avanzado' : ''}${o.clase ? ' ' + o.clase : ''}"${o.id ? ` id="${o.id}"` : ''}>
            <header class="est-card-cab">${I.tiene(o.icono) ? `<span class="est-card-ico">${I.svg(o.icono)}</span>` : ''}<div><h3>${esc(titulo)}</h3>${o.sub ? `<p>${esc(o.sub)}</p>` : ''}</div>${o.ayuda ? `<button type="button" class="est-ayuda" aria-label="Qué mide" data-ayuda="${esc(o.ayuda)}">?</button>` : ''}</header>
            ${o.cob || ''}${cuerpo}</article>`;
    }
    function encabezado(num, sobre, titulo, texto) {
        return `<div class="page-heading compact est-cab"><span class="chapter-mark">${esc(num)}</span><div><p class="overline">${esc(sobre)}</p><h2>${esc(titulo)}</h2>${texto ? `<p>${texto}</p>` : ''}</div></div>`;
    }
    function kpi(etq, valor, o = {}) {
        const num = typeof valor === 'number' && Number.isFinite(valor);
        return `<div class="est-kpi${o.avanzado ? ' avanzado' : ''}${o.clase ? ' ' + o.clase : ''}"${o.ids ? ` data-cajon='${esc(JSON.stringify(o.ids))}' data-cajon-t="${esc(etq)}" tabindex="0" role="button"` : ''}>
            ${I.tiene(o.icono) ? `<span class="est-kpi-ico">${I.svg(o.icono)}</span>` : ''}
            <span class="est-kpi-v"${num ? ` data-num="${valor}" data-dec="${o.dec ?? 0}"` : ''}>${num ? fmt(valor, o.dec ?? 0) : esc(valor ?? '—')}</span>${o.u ? `<span class="est-kpi-u">${esc(o.u)}</span>` : ''}
            <span class="est-kpi-e">${esc(etq)}</span>${o.nota ? `<span class="est-kpi-n">${esc(o.nota)}</span>` : ''}</div>`;
    }
    function contarArriba(raiz) {
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        $$('[data-num]', raiz).forEach(n => {
            const fin = Number(n.dataset.num), dec = Number(n.dataset.dec || 0);
            if (!Number.isFinite(fin) || Math.abs(fin) < 2) return;
            const t0 = performance.now(), dur = 900;
            const paso = t => {
                const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
                n.textContent = fmt(fin * e, dec);
                if (k < 1) requestAnimationFrame(paso); else n.textContent = fmt(fin, dec);
            };
            requestAnimationFrame(paso);
        });
    }
    const clic = (titulo, sub) => it => abrirCajon(it.label != null ? `${titulo}: ${it.label}` : titulo, it.ids || [], sub);
    function barrasDe(host, filas, o = {}) { G.barras(host, filas, {onClick: clic(o.titulo || 'Personajes', o.sub), ...o}); }

    /* ---------------------------------------------------------- cajón */
    function abrirCajon(titulo, ids, sub = '') {
        const d = $('#cajon');
        const ps = [...new Set(ids)].map(porId).filter(Boolean);
        $('#cajonTitulo').textContent = titulo;
        $('#cajonSub').textContent = sub || `${ps.length} personaje${ps.length === 1 ? '' : 's'}`;
        $('#cajonLista').innerHTML = ps.length ? ps.map(p => `<div class="est-cajon-fila">${chip(p)}<span class="est-cajon-info">${esc([nomJug(p.jugador), p.raza, p.clase, p.nivel ? 'Nivel ' + p.nivel : '', p.estado].filter(Boolean).join(' · '))}</span>
            <button type="button" class="est-mini" data-add-cmp="${esc(p.id)}" title="Añadir al comparador" aria-label="Añadir al comparador">${I.svg('balanza')}</button></div>`).join('') : '<p class="est-vacio-txt">Ningún personaje registrado.</p>';
        $('#cajonComparar').hidden = ps.length < 2;
        $('#cajonComparar').onclick = () => { st.comparar = ps.slice(0, 6).map(p => p.id); d.close(); ir('comparador'); };
        if (!d.open) d.showModal();
    }
    document.addEventListener('click', e => {
        const c = e.target.closest('[data-cajon]');
        if (c) { abrirCajon(c.dataset.cajonT || 'Personajes', JSON.parse(c.dataset.cajon || '[]')); return; }
        const a = e.target.closest('[data-add-cmp]');
        if (a) { const id = a.dataset.addCmp; if (!st.comparar.includes(id)) st.comparar = [...st.comparar, id].slice(-6); a.innerHTML = I.svg('check'); st.sucio.add('comparador'); return; }
        const x = e.target.closest('[data-cerrar]');
        if (x) x.closest('dialog')?.close();
        const h = e.target.closest('[data-ayuda]');
        if (h) { G.mostrar(`<strong>Qué mide</strong><br>${esc(h.dataset.ayuda)}`, {target: h}); setTimeout(G.ocultar, 4200); }
        const ir2 = e.target.closest('[data-ir]');
        if (ir2) { e.preventDefault(); ir(ir2.dataset.ir); }
    });
    document.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.est-kpi[data-cajon]')) { e.preventDefault(); e.target.click(); }
    });
    $$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

    /* ---------------------------------------------------------- filtros */
    function opciones(sel, valores, etiqueta = v => v) {
        const actual = sel.value;
        const primero = sel.options[0].outerHTML;
        sel.innerHTML = primero + valores.map(v => `<option value="${esc(v.value ?? v)}">${esc(v.label ?? etiqueta(v))}</option>`).join('');
        sel.value = actual;
    }
    function montarFiltros() {
        const P = st.ds.base.personajes;
        const uniq = (f) => [...new Set(P.map(f).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
        opciones($('#fJugador'), st.ds.base.jugadores.filter(j => P.some(p => p.jugador === j.id)).map(j => ({value: j.id, label: j.nombre + (j.activo ? '' : ' (antiguo)')})));
        opciones($('#fClase'), [...new Set(P.flatMap(p => (p.clases || []).map(c => c.clase).concat(p.clase && !(p.clases || []).length ? [p.clase] : [])))].sort((a, b) => a.localeCompare(b, 'es')));
        opciones($('#fRaza'), uniq(p => p.raza));
        opciones($('#fLinaje'), uniq(p => p.linaje));
        opciones($('#fSexo'), uniq(p => p.sexo));
        const cont = $('#fEstados');
        cont.innerHTML = M.ESTADOS.map(s => `<label class="est-chip" style="--c:${esc(st.ds.base.estados?.[s] || '#8c7d68')}"><input type="checkbox" value="${esc(s)}" checked><span>${esc(s)}</span></label>`).join('');
        const leer = () => {
            const f = st.filtros;
            f.buscar = $('#fBuscar').value.trim();
            f.jugador = $('#fJugador').value; f.clase = $('#fClase').value; f.raza = $('#fRaza').value;
            f.linaje = $('#fLinaje').value; f.sexo = $('#fSexo').value;
            f.nivelMin = $('#fNivelMin').value; f.nivelMax = $('#fNivelMax').value;
            f.multiclase = $('#fMulti').value; f.hoja = $('#fHoja').value; f.desde = $('#fDesde').value; f.hasta = $('#fHasta').value;
            f.npc = $('#fNpc').checked;
            f.estados = $$('input', cont).filter(i => i.checked).map(i => i.value);
            guardarFiltros();
            refrescar();
        };
        let t;
        $$('#filtros input, #filtros select').forEach(n => n.addEventListener(n.type === 'search' || n.type === 'number' ? 'input' : 'change', () => { clearTimeout(t); t = setTimeout(leer, 160); }));
        $('#fMas').addEventListener('click', () => { const a = $('#fAvanzados'); a.hidden = !a.hidden; $('#fMas').setAttribute('aria-expanded', String(!a.hidden)); });
        $('#fReset').addEventListener('click', () => { st.filtros = M.filtrosVacios(); pintarFiltros(); guardarFiltros(); refrescar(); });
        try { const g = JSON.parse(sessionStorage.getItem('est-filtros') || 'null'); if (g) { st.filtros = {...M.filtrosVacios(), ...g}; pintarFiltros(); } } catch (_) {}
    }
    function pintarFiltros() {
        const f = st.filtros;
        $('#fBuscar').value = f.buscar; $('#fJugador').value = f.jugador; $('#fClase').value = f.clase; $('#fRaza').value = f.raza;
        $('#fLinaje').value = f.linaje; $('#fSexo').value = f.sexo; $('#fNivelMin').value = f.nivelMin; $('#fNivelMax').value = f.nivelMax;
        $('#fMulti').value = f.multiclase; $('#fHoja').value = f.hoja; $('#fDesde').value = f.desde; $('#fHasta').value = f.hasta; $('#fNpc').checked = f.npc;
        $$('#fEstados input').forEach(i => { i.checked = f.estados.includes(i.value); });
    }
    function guardarFiltros() { try { sessionStorage.setItem('est-filtros', JSON.stringify(st.filtros)); } catch (_) {} }
    function filtrosActivos() {
        const f = st.filtros, v = M.filtrosVacios();
        return Object.keys(v).filter(k => JSON.stringify(f[k]) !== JSON.stringify(v[k])).length;
    }
    /* ---------------------------------------------------------- comparación de alturas
       Traída de la antigua pestaña «Gráficos» de Archivos (mismo dibujo y estilos
       .height-* de ../style.css): todos a la misma escala, y la altura VISIBLE de
       cada retrato es la del personaje, sin contar el margen transparente. */
    function limitesVisibles(img) {
        const nw = img.naturalWidth || 0, nh = img.naturalHeight || 0;
        if (!nw || !nh) return {left: 0, top: 0, right: 1, bottom: 1};
        const sh = Math.min(420, nh), sw = Math.max(1, Math.round(nw * (sh / nh)));
        const cv = document.createElement('canvas');
        cv.width = sw; cv.height = sh;
        const ctx = cv.getContext('2d', {willReadFrequently: true});
        if (!ctx) return {left: 0, top: 0, right: 1, bottom: 1};
        try {
            ctx.drawImage(img, 0, 0, sw, sh);
            const d = ctx.getImageData(0, 0, sw, sh).data;
            let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
            for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
                if (d[(y * sw + x) * 4 + 3] <= 18) continue;
                if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
            }
            if (x1 < x0 || y1 < y0) return {left: 0, top: 0, right: 1, bottom: 1};
            return {left: x0 / sw, top: y0 / sh, right: (x1 + 1) / sw, bottom: (y1 + 1) / sh};
        } catch (_) { return {left: 0, top: 0, right: 1, bottom: 1}; }
    }
    function ajustarRetratoAltura(img) {
        const per = img.closest('.height-person'), marco = img.closest('.height-portrait');
        if (!per || !marco || !img.naturalWidth || !img.naturalHeight) return;
        const alto = Number(per.dataset.heightPx || 0);
        if (!alto) return;
        const b = limitesVisibles(img);
        const ch = Math.max(.05, b.bottom - b.top), cw = Math.max(.05, b.right - b.left);
        const H = alto / ch, W = H * (img.naturalWidth / img.naturalHeight), vis = W * cw;
        marco.style.width = Math.max(20, vis) + 'px'; marco.style.height = alto + 'px';
        Object.assign(img.style, {width: W + 'px', height: H + 'px', left: -W * b.left + 'px', top: -H * b.top + 'px'});
        const hueco = Math.max(76, Math.ceil(vis + 18));
        per.style.width = hueco + 'px'; per.style.flexBasis = hueco + 'px';
        per.classList.add('height-image-ready');
    }
    function alturasAEscala(host, gente) {
        if (!host) return;
        const filas = gente.filter(p => p.altura != null && p.altura >= .4 && p.altura <= 3.5)
            .sort((a, b) => a.altura - b.altura || a.nombre.localeCompare(b.nombre, 'es'));
        if (!filas.length) { G.vacio(host, 'Ningún personaje del filtro tiene altura registrada.'); return; }
        const maxCm = Math.max(200, Math.ceil(Math.max(...filas.map(p => p.altura * 100)) / 10) * 10 + 10);
        const plot = Math.min(540, Math.max(420, Math.round(maxCm * 2.2))), pxCm = plot / maxCm;
        const lineas = [], marcas = [];
        for (let cm = 0; cm <= maxCm; cm += 10) {
            lineas.push(`<div class="height-grid-line${cm % 50 === 0 ? ' major' : ''}" style="bottom:${cm * pxCm}px"></div>`);
            if (cm % 20 === 0) marcas.push(`<span style="bottom:${cm * pxCm}px">${cm} cm</span>`);
        }
        const silueta = `<svg viewBox="0 0 100 300" role="presentation" focusable="false"><circle cx="50" cy="28" r="24"></circle><path d="M38 54 C28 63 23 83 22 111 L7 164 C4 174 9 181 17 180 L34 128 L36 181 L30 292 L47 292 L51 195 L56 292 L73 292 L66 181 L68 128 L84 180 C93 181 97 174 94 164 L78 111 C77 83 72 63 62 54 Z"></path></svg>`;
        const personas = filas.map(p => {
            const px = Math.round(p.altura * 100 * pxCm), cm = Math.round(p.altura * 100), src = p.retrato || '';
            return `<a class="height-person${p.estado === 'Activo' ? '' : ' is-inactive'}" href="${esc(urlPj(p.id))}" data-height-px="${px}" style="--person-height:${px}px" title="${esc(p.nombre)} · ${cm} cm">
                <span class="height-value">${cm} cm</span>
                <span class="height-portrait" aria-hidden="true">${src ? `<img class="height-photo" src="${esc(src)}" alt="" decoding="async">` : ''}<span class="height-fallback"${src ? ' hidden' : ''}>${silueta}</span></span>
                <span class="height-name">${esc(p.nombre)}</span><span class="height-player">${esc(p.jugador ? nomJug(p.jugador) : '')}</span></a>`;
        }).join('');
        host.innerHTML = `<div class="height-scroll est-alturas"><div class="height-stage" style="--height-plot-px:${plot}px;--height-max-cm:${maxCm}" aria-label="Comparación de alturas de los personajes"><div class="height-axis" aria-hidden="true">${marcas.join('')}</div><div class="height-plot"><div class="height-grid">${lineas.join('')}</div><div class="height-people">${personas}</div></div></div></div><p class="gx-nota">${fmt(filas.length, 0)} personaje${filas.length === 1 ? '' : 's'} con altura registrada, del más bajo al más alto.</p>`;
        $$('.height-photo', host).forEach(img => {
            const fit = () => ajustarRetratoAltura(img);
            if (img.complete && img.naturalWidth) fit(); else img.addEventListener('load', fit, {once: true});
            img.addEventListener('error', () => { img.hidden = true; if (img.nextElementSibling) img.nextElementSibling.hidden = false; }, {once: true});
        });
    }
    /* ---------------------------------------------------------- barra de secciones
       Si las pestañas no caben, solo la barra se desliza (nunca la página) y
       aparecen dos flechas; la pestaña activa se lleva siempre a la vista. */
    function centrarPestana(a) {
        const ul = $('#indLista');
        if (!ul || ul.scrollWidth <= ul.clientWidth + 1) return;
        const x = a.offsetLeft - ul.offsetLeft - (ul.clientWidth - a.offsetWidth) / 2;
        ul.scrollTo({left: Math.max(0, x), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    }
    function iniciarIndice() {
        const ul = $('#indLista'), izq = $('#indIzq'), der = $('#indDer'), nav = $('.est-indice');
        if (!ul || !izq || !der) return;
        const pintar = () => {
            const sobra = ul.scrollWidth > ul.clientWidth + 1;
            nav.classList.toggle('desborda', sobra);
            izq.hidden = der.hidden = !sobra;
            izq.disabled = ul.scrollLeft <= 1;
            der.disabled = ul.scrollLeft + ul.clientWidth >= ul.scrollWidth - 1;
        };
        const mover = d => ul.scrollBy({left: d * Math.max(160, ul.clientWidth * .7), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
        izq.addEventListener('click', () => mover(-1));
        der.addEventListener('click', () => mover(1));
        ul.addEventListener('scroll', pintar, {passive: true});
        // Flechas del teclado dentro de la barra: de una pestaña a la siguiente, Inicio/Fin a los extremos.
        ul.addEventListener('keydown', e => {
            const tabs = $$('a', ul), i = tabs.indexOf(document.activeElement);
            if (i < 0) return;
            const k = {ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1}[e.key];
            if (k == null) return;
            e.preventDefault();
            const t = tabs[(k + tabs.length) % tabs.length];
            t.focus(); centrarPestana(t);
        });
        if ('ResizeObserver' in window) new ResizeObserver(pintar).observe(ul); else addEventListener('resize', pintar);
        document.fonts?.ready?.then(pintar);
        pintar();
    }
    /** Nombre legible de cada filtro aplicado, para el resumen bajo los filtros. */
    function filtrosAplicados() {
        const f = st.filtros, v = M.filtrosVacios(), sel = id => { const o = $('#' + id); return o && o.selectedIndex > 0 ? o.options[o.selectedIndex].text : ''; };
        const out = [];
        if (f.buscar) out.push(`búsqueda «${f.buscar}»`);
        if (f.jugador) out.push('jugador: ' + sel('fJugador'));
        if (f.clase) out.push('clase: ' + sel('fClase'));
        if (f.raza) out.push('raza: ' + sel('fRaza'));
        if (JSON.stringify(f.estados) !== JSON.stringify(v.estados)) out.push('estados: ' + (f.estados.length ? f.estados.join(', ') : 'ninguno'));
        if (f.npc) out.push('con NPC');
        if (f.linaje) out.push('linaje: ' + sel('fLinaje'));
        if (f.sexo) out.push('sexo: ' + sel('fSexo'));
        if (f.nivelMin || f.nivelMax) out.push(`nivel ${f.nivelMin || 1} a ${f.nivelMax || 20}`);
        if (f.multiclase) out.push(f.multiclase === 'si' ? 'solo multiclase' : 'sin multiclase');
        if (f.hoja) out.push('con hoja importada');
        if (f.desde || f.hasta) out.push(`registrados ${f.desde ? 'desde ' + f.desde : ''}${f.desde && f.hasta ? ' ' : ''}${f.hasta ? 'hasta ' + f.hasta : ''}`);
        return out;
    }
    function pintarCuenta() {
        const L = lista(), tot = st.ds.base.personajes.filter(p => st.filtros.npc || !p.npc).length;
        const n = filtrosActivos();
        const ap = filtrosAplicados();
        $('#fCuenta').innerHTML = `<span class="est-cuenta-n"><strong>${fmt(L.length, 0)}</strong> expediente${L.length === 1 ? '' : 's'} encontrado${L.length === 1 ? '' : 's'}</span>`
            + `<span class="est-cuenta-t">de ${fmt(st.ds.base.personajes.length, 0)} en total${!st.filtros.npc ? ' (los NPC quedan fuera)' : ''}</span>`
            + `<span class="est-cuenta-f">${ap.length ? `Filtros aplicados (${ap.length}): ${esc(ap.join(' · '))}` : 'Sin filtros aplicados'}</span>`;
        $('#fReset').classList.toggle('activo', n > 0);
        void tot;
    }
    function refrescar() {
        pintarCuenta();
        Object.keys(SECCIONES).forEach(s => st.sucio.add(s));
        dibujar(st.sec);
    }

    /* ---------------------------------------------------------- navegación */
    function ir(sec, desdeHash = false) {
        if (!SECCIONES[sec]) sec = 'panorama';
        st.sec = sec;
        $$('.est-indice a').forEach(a => { const on = a.dataset.sec === sec; a.classList.toggle('activo', on); a.setAttribute('aria-selected', String(on)); if (on) centrarPestana(a); });
        $$('.est-sec').forEach(s => { s.hidden = s.dataset.sec !== sec; });
        if (!desdeHash) {
            const extra = sec === 'comparador' && st.comparar.length ? '=' + st.comparar.map(encodeURIComponent).join(',') : '';
            history.replaceState(null, '', '#' + sec + extra);
        }
        dibujar(sec);
    }
    async function dibujar(sec) {
        const host = $('#sec-' + sec);
        if (!host || !st.ds.base) return;
        if (host.dataset.listo && !st.sucio.has(sec)) return;
        const faltan = (NECESITA[sec] || []).filter(p => st.ds[PARTES[p]] === undefined);
        if (faltan.length) {
            if (!host.dataset.listo) host.innerHTML = '<div class="est-cargando chico"><span class="est-vela" aria-hidden="true"></span><p>Abriendo los libros de registro…</p></div>';
            await Promise.all(faltan.map(cargar));
            if (st.sec !== sec) { st.sucio.add(sec); return; }
        }
        st.sucio.delete(sec);
        host.dataset.listo = '1';
        try { SECCIONES[sec](host); } catch (e) { console.error(e); host.innerHTML = `<div class="est-error">No se pudo dibujar esta sección: ${esc(e.message)}</div>`; }
        host.classList.remove('est-entrada'); void host.offsetWidth; host.classList.add('est-entrada');
        contarArriba(host);
    }
    $$('.est-indice a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); ir(a.dataset.sec); }));
    iniciarIndice();
    addEventListener('hashchange', () => leerHash());
    function leerHash() {
        const h = decodeURIComponent(location.hash.slice(1));
        const [sec, arg] = h.split('=');
        if (sec === 'comparador' && arg) st.comparar = arg.split(',').filter(Boolean).slice(0, 6);
        ir(sec || 'panorama', true);
    }

    /* ======================================================= SECCIONES */
    const SECCIONES = {};

    /* ---------------------------------------------------------- Panorama */
    SECCIONES.panorama = host => {
        const L = lista(), C = ctx(), B = st.ds.base;
        const todos = B.personajes;
        const est = s => L.filter(p => p.estado === s);
        const jugs = new Set(L.map(p => p.jugador).filter(Boolean));
        const conNivel = L.filter(p => p.nivel != null), conEdad = L.filter(p => p.edad != null);
        const niv = M.resumen(conNivel.map(p => p.nivel));
        const prim = L.filter(p => p.primera).sort((a, b) => a.primera.f.localeCompare(b.primera.f));
        const antiguo = prim.length ? prim.filter(p => p.primera.f === prim[0].primera.f) : [];
        const reciente = prim.length ? prim.filter(p => p.primera.f === prim[prim.length - 1].primera.f) : [];
        const razas = new Set(L.map(p => p.raza).filter(Boolean)), clases = new Set(L.flatMap(p => (p.clases || []).map(c => c.clase)).concat(L.map(p => p.clase)).filter(c => c && M.fold(c) !== 'multiclase'));
        const multi = L.filter(p => p.multiclase);
        const fechaL = f => new Date(f + 'T12:00:00').toLocaleDateString('es-CL', {day: 'numeric', month: 'short', year: 'numeric'});
        const campos = [
            ['Raza', p => p.raza], ['Clase', p => p.clase], ['Nivel', p => p.nivel], ['Seis atributos', p => M.abCompleto(p) || null], ['Edad', p => p.edad],
            ['Altura', p => p.altura], ['Sexo', p => p.sexo], ['Retrato', p => p.mini || null], ['Hoja importada (combate, habilidades, idiomas)', p => p.hoja || null],
        ];
        const cur = M.curiosidades(C);
        const c1 = M.siguienteCuriosidad(cur, vistas());
        const rec = M.salon(C).filter(r => r.estado === 'ok');
        const tres = ['magnate', 'titan', 'veterano', 'relampago', 'magnetico', 'camarada'].map(id => rec.find(r => r.id === id)).filter(Boolean).slice(0, 3);
        host.innerHTML = encabezado('I', 'Censo del gremio', 'Panorama general', 'La composición y el estado actual del gremio, calculados desde los expedientes reales. Toca cualquier número para ver los personajes que lo forman.') + `
            <div class="est-kpis">
                ${kpi('Jugadores con personajes', jugs.size, {icono: 'gente', nota: `${B.jugadores.length} jugadores reales en total`})}
                ${kpi('Personajes en el filtro', L.length, {icono: 'floron', ids: L.map(p => p.id)})}
                ${kpi('Activos', est('Activo').length, {icono: '', ids: est('Activo').map(p => p.id), clase: 'activo'})}
                ${kpi('Retirados', est('Retirado').length, {icono: '', ids: est('Retirado').map(p => p.id)})}
                ${kpi('Caídos', est('Muerto').length, {icono: 'cruz', ids: est('Muerto').map(p => p.id), clase: 'muerto'})}
                ${kpi('Desaparecidos', est('Desaparecido').length, {icono: '', ids: est('Desaparecido').map(p => p.id), avanzado: true})}
                ${kpi('Schrödinger', est('Schrödinger').length, {icono: '', ids: est('Schrödinger').map(p => p.id), nota: 'ni vivos ni muertos'})}
                ${kpi('NPC registrados', todos.filter(p => p.npc).length, {icono: 'mascaras', ids: todos.filter(p => p.npc).map(p => p.id), nota: st.filtros.npc ? 'incluidos' : 'fuera de los cálculos'})}
                ${kpi('Personajes por jugador', jugs.size ? L.filter(p => p.jugador).length / jugs.size : null, {dec: 1, icono: 'balanza', avanzado: true})}
                ${kpi('Nivel promedio', niv.media, {dec: 1, icono: 'estrella', nota: `${conNivel.length} con nivel · máx ${niv.max ?? '—'} · mín ${niv.min ?? '—'}`, ids: conNivel.map(p => p.id)})}
                ${kpi('Edad promedio', conEdad.length ? M.media(conEdad.map(p => p.edad)) : null, {dec: 0, u: 'años', icono: 'reloj', nota: `${conEdad.length} con edad · la mediana es ${fmt(M.resumen(conEdad.map(p => p.edad)).mediana, 0)}`})}
                ${kpi('Razas distintas', razas.size, {icono: 'gente'})}
                ${kpi('Clases distintas', clases.size, {icono: 'espadas'})}
                ${kpi('Multiclase', multi.length, {icono: 'mascaras', ids: multi.map(p => p.id)})}
                ${kpi('Subclases', 'Sin registrar', {icono: '', nota: 'el expediente no guarda la subclase', avanzado: true})}
                ${kpi('Gremios y facciones', 'Sin registrar', {icono: 'bandera', nota: 'no hay campo de afiliación', avanzado: true})}
            </div>
            <div class="est-grid">
                ${tarjeta('El gremio al completo', '<div id="pnMosaico"></div>', {icono: 'escudo', ancha: true, sub: 'Un retrato por aventurero. El color del marco es su estado: toca uno para abrir su folio.'})}
                ${tarjeta('¿Cómo están?', '<div id="pnDona"></div>', {icono: 'vela'})}
                ${tarjeta('Primeras y últimas incorporaciones', `<div class="est-dos">
                    <div><h4>Más antiguos documentados</h4><p class="est-dato">${antiguo.length ? fechaL(antiguo[0].primera.f) : '—'}</p>${chips(antiguo.map(p => p.id), 8)}<p class="est-mini-nota">${antiguo.length > 1 ? `${antiguo.length} personajes comparten la primera fecha: la web empezó a registrar ese día.` : ''}</p></div>
                    <div><h4>Incorporado más recientemente</h4><p class="est-dato">${reciente.length ? fechaL(reciente[0].primera.f) : '—'}</p>${chips(reciente.map(p => p.id), 8)}<p class="est-mini-nota">${reciente[0] ? esc(reciente[0].primera.fuente) : ''}</p></div></div>`,
                    {icono: 'columna', sub: 'Fecha de la primera huella en la web (Banca, misión o expediente). No es una fecha del mundo de campaña.', cob: cob(prim.length, L.length)})}
                ${tarjeta('Estados por jugador', '<div id="pnEstados"></div>', {icono: 'gente', sub: 'Cuántos personajes de cada jugador siguen activos, se retiraron o cayeron.', ancha: true})}
                ${tarjeta('Curiosidad del día', `<blockquote class="est-cita">${c1 ? esc(c1.texto) : 'Aún no hay suficientes datos.'}</blockquote>${c1?.ids?.length ? chips(c1.ids, 6) : ''}<p><a href="#curiosidades" data-ir="curiosidades" class="est-link">Descubrir más curiosidades</a></p>`, {icono: 'estrella', clase: 'est-card-cita'})}
                ${tarjeta('Del Salón de la Fama', `<div class="est-mini-salon">${tres.map(r => `<div class="est-mini-rec"><span class="est-medalla">${I.svg(r.ico)}</span><div><strong>${esc(r.t)}</strong><small>${esc(r.d)} · ${esc(r.texto)}</small>${chips(r.ganadores.map(g => g.id), 3)}</div></div>`).join('') || '<p>Sin récords todavía.</p>'}<p><a href="#salon" data-ir="salon" class="est-link">Entrar al Salón de la Fama</a></p></div>`, {icono: 'copa'})}
                ${tarjeta('¿Qué tan completo está el archivo?', '<div id="pnCob"></div>', {icono: 'pluma', sub: 'Porcentaje de los personajes del filtro que tienen cada dato. Lo que falta no se cuenta como cero: se deja fuera del cálculo.', ancha: true, avanzado: true})}
                ${tarjeta('Composición por estado', '<div id="pnEst"></div>', {icono: '', avanzado: true})}
            </div>`;
        const filasJ = [...new Set(L.map(p => p.jugador))].map(j => {
            const pj = L.filter(p => p.jugador === j);
            const partes = {};
            M.ESTADOS.forEach(s => { const ids = pj.filter(p => p.estado === s).map(p => p.id); partes[s] = {value: ids.length, ids, label: s}; });
            return {label: j ? nomJug(j) : 'Sin dueño (NPC u otros)', partes, total: pj.length};
        }).sort((a, b) => b.total - a.total);
        G.apiladas($('#pnEstados'), filasJ, M.ESTADOS.map(s => ({key: s, label: s, color: B.estados?.[s]})), {onClick: it => abrirCajon(it.label, it.ids)});
        barrasDe($('#pnCob'), campos.map(([n, f]) => { const c = M.cobertura(L, f); return {label: n, value: L.length ? (c.n / L.length) * 100 : 0, sub: `${c.n}/${L.length}`, ids: L.filter(p => f(p) == null || f(p) === '').map(p => p.id), nota: 'Clic: personajes a los que les falta este dato'}; }),
            {fmt: v => fmt(v, 0) + ' %', max: 100, porcentaje: false, titulo: 'Les falta el dato', color: '#3f7f1f'});
        const ordenEst = Object.fromEntries(M.ESTADOS.map((e, i) => [e, i]));
        G.mosaico($('#pnMosaico'), L.slice().sort((a, b) => (ordenEst[a.estado] - ordenEst[b.estado]) || a.nombre.localeCompare(b.nombre, 'es')).map(p => ({id: p.id, label: p.nombre, img: p.mini, color: B.estados?.[p.estado], sub: [p.estado, nomJug(p.jugador), p.raza, p.clase].filter(Boolean).join(' · ')})),
            {href: it => urlPj(it.id), colSub: 'Estado · jugador · raza · clase', leyenda: G.leyenda(M.ESTADOS.filter(e => est(e).length).map(e => ({label: `${e} (${est(e).length})`, color: B.estados?.[e]})))});
        G.dona($('#pnDona'), M.ESTADOS.map(s => ({label: s, value: est(s).length, ids: est(s).map(p => p.id), color: B.estados?.[s]})), {centro: 'aventureros', onClick: clic('Estado')});
        barrasDe($('#pnEst'), M.ESTADOS.map(s => ({label: s, value: est(s).length, ids: est(s).map(p => p.id), color: B.estados?.[s]})), {titulo: 'Estado'});
    };

    /* ---------------------------------------------------------- Demografía */
    function cortes(valores, bordes, etiqueta) {
        return bordes.slice(0, -1).map((b, i) => {
            const hi = bordes[i + 1];
            const ids = valores.filter(x => x.v >= b && x.v < hi).map(x => x.id);
            return {label: etiqueta(b, hi), value: ids.length, ids};
        });
    }
    SECCIONES.demografia = host => {
        const L = lista(), B = st.ds.base, crit = B.criterios;
        const razas = M.contar(L, p => p.raza), linajes = M.contar(L, p => p.linaje);
        const clasesPj = M.contar(L, p => (p.clases || []).length ? p.clases.map(c => c.clase) : p.clase);
        const catalogo = Object.keys(crit.clases || {});
        const nunca = catalogo.filter(c => !clasesPj.some(x => x.label === c));
        const nivelesClase = {};
        L.forEach(p => (p.clases || []).forEach(c => { if (c.nivel) { nivelesClase[c.clase] ??= {value: 0, ids: []}; nivelesClase[c.clase].value += c.nivel; nivelesClase[c.clase].ids.push(p.id); } }));
        const multi = L.filter(p => p.multiclase);
        const combosMulti = M.contar(multi.filter(p => (p.clases || []).length > 1), p => p.clases.map(c => c.clase).sort().join(' / '));
        const unicas = razas.filter(r => r.value === 1);
        host.innerHTML = encabezado('II', 'Censo del gremio', 'Demografía', 'Razas, linajes, clases y rasgos personales. Las variantes de escritura («Semi Elfo», «Semi-Elfo») se agrupan con los alias de «Cómo se calcula»; los «?» cuentan como dato faltante.') + `
            <div class="est-grid">
                ${tarjeta('El pueblo del gremio', '<div id="dmPueblo"></div>', {icono: 'gente', ancha: true, sub: 'Registro censal por linaje: cada barra es la población de ese linaje, a la misma escala, con su cantidad exacta y su parte del total filtrado. Toca una fila (o pulsa Intro) para ver la lista de sus aventureros.'})}
                ${tarjeta('Los estandartes de las clases', '<div id="dmEstandartes"></div>', {icono: 'bandera', ancha: true, sub: 'Cuanto más larga la tela, más aventureros de esa clase.'})}
                ${tarjeta('Comparación de alturas', `<label class="est-chk est-alt-solo"><input type="checkbox" id="dmAltSolo"${st.altSoloActivos ? ' checked' : ''}> Solo personajes activos</label><div id="dmAlturas"></div>`, {icono: 'regla', ancha: true, sub: 'Todos los personajes del filtro con altura registrada, sobre la misma escala. Los retratos se escalan según su altura real (se descuenta el margen transparente de la imagen). Haz clic en uno para abrir su expediente.'})}
                ${tarjeta('Razas', '<div id="dmRazas"></div>', {icono: 'gente', avanzado: true, cob: cob(M.cobertura(L, p => p.raza).n, L.length), sub: `${razas.length} razas distintas · ${unicas.length} con un solo representante`})}
                ${tarjeta('Linajes', '<div id="dmLinajes"></div>', {icono: 'arbol', avanzado: true, sub: 'Las subrazas se agrupan en su linaje (Alto Elfo cuenta como Elfo; Humano variante, como Humano).', cob: cob(M.cobertura(L, p => p.linaje).n, L.length)})}
                ${tarjeta('Clases: personajes que la tienen', '<div id="dmClases"></div>', {icono: 'espadas', avanzado: true, cob: cob(M.cobertura(L, p => p.clase).n, L.length), sub: nunca.length ? `Nunca usadas: ${nunca.join(', ')}.` : 'Todas las clases del catálogo se han jugado.'})}
                ${tarjeta('Clases: niveles invertidos', '<div id="dmNiveles"></div>', {icono: 'estrella', avanzado: true, sub: 'Suma de niveles en cada clase. Solo personajes con nivel registrado (un multiclase reparte sus niveles).', cob: cob(L.filter(p => (p.clases || []).some(c => c.nivel)).length, L.length)})}
                ${tarjeta('Raza × clase', '<div id="dmRxC"></div>', {icono: '', ancha: true, avanzado: true, sub: 'Combinaciones más habituales (las 8 razas y 10 clases con más personajes). Las celdas vacías son combinaciones que nunca se jugaron.'})}
                ${tarjeta('Preferencias de cada jugador', '<div id="dmJxC"></div>', {icono: 'gente', ancha: true, sub: 'Cuántos personajes de cada clase ha creado cada jugador.'})}
                ${tarjeta('Multiclase', `<div id="dmMulti"></div>`, {icono: 'mascaras', sub: `${multi.length} personajes multiclase.${multi.some(p => !(p.clases || []).length) ? ' Algunos solo dicen «Multiclase» sin detallar: importar su hoja lo resuelve.' : ''}`})}
                ${tarjeta('Razas únicas', unicas.length ? `<div class="est-unicas">${unicas.map(r => `<div><strong>${esc(r.label)}</strong>${chips(r.ids, 1)}</div>`).join('')}</div>` : '<p class="est-vacio-txt">Ninguna.</p>', {icono: '', sub: 'Representadas por un solo personaje.'})}
                ${tarjeta('Sexo', '<div id="dmSexo"></div>', {icono: 'gente', cob: cob(M.cobertura(L, p => p.sexo).n, L.length)})}
                ${tarjeta('Edades', '<div id="dmEdad"></div>', {icono: 'reloj', cob: cob(M.cobertura(L, p => p.edad).n, L.length), sub: 'Tramos irregulares: hay elfos de siglos y humanos de veinte.'})}
                ${tarjeta('Alturas', '<div id="dmAltura"></div>', {icono: 'regla', avanzado: true, cob: cob(M.cobertura(L, p => p.altura).n, L.length)})}
                ${tarjeta('Altura por linaje', '<div id="dmAlturaL"></div>', {icono: 'regla', avanzado: true, sub: 'Caja = la mitad central; raya = mediana; rombo = media. Linajes con 2 o más medidas.'})}
                ${tarjeta('Tipo de criatura', '<div id="dmTipo"></div>', {icono: '', avanzado: true, cob: cob(M.cobertura(L, p => p.tipoCriatura).n, L.length)})}
                ${tarjeta('Nivel de amenaza', '<div id="dmAmenaza"></div>', {icono: 'calavera', cob: cob(M.cobertura(L, p => p.amenaza).n, L.length), sub: 'Como lo anota el archivero en cada expediente.'})}
                ${tarjeta('Peso', '<div id="dmPeso"></div>', {icono: 'balanza', avanzado: true, cob: cob(M.cobertura(L, p => p.peso).n, L.length), sub: 'Solo existe en las hojas importadas (PDF).'})}
                ${tarjeta('Alineamiento', '<div id="dmAlin"></div>', {icono: 'balanza', cob: cob(M.cobertura(L, p => p.hoja?.alin).n, L.length), sub: 'De las hojas importadas.'})}
                ${tarjeta('Trasfondo', '<div id="dmTras"></div>', {icono: 'libro', cob: cob(M.cobertura(L, p => p.hoja?.tras).n, L.length), sub: 'De las hojas importadas.'})}
                ${tarjeta('Idiomas', '<div id="dmIdiomas"></div>', {icono: 'pergamino', cob: cob(M.cobertura(L, p => p.hoja?.textoCompetencias ? 1 : null).n, L.length), sub: 'Reconocidos en el texto «Competencias e idiomas» de la hoja.'})}
                ${tarjeta('Lugar de origen, religión, gremio', '<p class="est-falta">Estos datos todavía no se registran en ningún módulo. Ver «Historia › Lo que falta registrar».</p>', {icono: 'bandera'})}
            </div>`;
        barrasDe($('#dmRazas'), razas.slice(0, 18), {titulo: 'Raza', compacto: true, color: '#2f6fb8'});
        G.treemap($('#dmLinajes'), linajes.slice(0, 16), {onClick: clic('Linaje')});
        barrasDe($('#dmClases'), clasesPj, {titulo: 'Clase', colores: true, compacto: true});
        barrasDe($('#dmNiveles'), Object.entries(nivelesClase).map(([k, v]) => ({label: k, value: v.value, ids: v.ids})).sort((a, b) => b.value - a.value), {titulo: 'Niveles en', fmt: v => fmt(v, 0) + ' niv.', color: '#6b4fc4'});
        const R = razas.slice(0, 8).map(r => r.label), Cl = clasesPj.filter(c => M.fold(c.label) !== 'multiclase').slice(0, 10).map(c => c.label);
        G.calor($('#dmRxC'), R.map(r => ({label: r})), Cl.map(c => ({label: c})), (i, k) => {
            const ids = L.filter(p => p.raza === R[i] && ((p.clases || []).some(c => c.clase === Cl[k]) || p.clase === Cl[k])).map(p => p.id);
            return ids.length ? {v: ids.length, ids, texto: String(ids.length), tip: `${ids.length} personaje${ids.length === 1 ? '' : 's'}`} : {v: null, vacio: '·', titulo: 'Nunca jugada'};
        }, {onClick: it => abrirCajon('Raza × clase', it.ids)});
        const Js = [...new Set(L.map(p => p.jugador).filter(Boolean))].sort((a, b) => nomJug(a).localeCompare(nomJug(b), 'es'));
        const Cl2 = clasesPj.slice(0, 14).map(c => c.label);
        G.calor($('#dmJxC'), Js.map(j => ({label: nomJug(j), img: jugador(j)?.icono})), Cl2.map(c => ({label: c})), (i, k) => {
            const ids = L.filter(p => p.jugador === Js[i] && ((p.clases || []).some(c => c.clase === Cl2[k]) || p.clase === Cl2[k])).map(p => p.id);
            return ids.length ? {v: ids.length, ids, texto: String(ids.length), tip: `${ids.length} personaje${ids.length === 1 ? '' : 's'}`} : {v: null};
        }, {onClick: it => abrirCajon('Jugador × clase', it.ids)});
        if (combosMulti.length) barrasDe($('#dmMulti'), combosMulti, {titulo: 'Multiclase'}); else G.vacio($('#dmMulti'), multi.length ? 'Los multiclase no detallan sus clases.' : 'No hay personajes multiclase en el filtro.');
        G.dona($('#dmSexo'), M.contar(L, p => p.sexo).map((x, i) => ({...x, color: G.colorCat(i)})), {centro: 'con sexo anotado', onClick: clic('Sexo')});
        {
            // Registro censal por linaje: mismo conjunto filtrado (L) para barras, cifras, % y listas.
            const sinLin = L.filter(p => !p.linaje).length;
            const filasC = linajes.slice(0, 14).map(x => {
                const sub = M.contar(L.filter(p => p.linaje === x.label), p => p.raza).filter(r => r.label !== x.label);
                return {...x, iconoHtml: icoRaza(x.label), extra: sub.length ? 'Incluye ' + sub.map(r => `${r.label} (${r.value})`).join(', ') : ''};
            });
            const resto = linajes.slice(14);
            if (resto.length) filasC.push({label: `Otros linajes (${resto.length} distintos)`, value: resto.reduce((a, x) => a + x.value, 0), ids: resto.flatMap(x => x.ids || []), iconoHtml: I.svg('linaje'), extra: resto.map(x => x.label).join(', ')});
            G.censo($('#dmPueblo'), filasC, {total: L.length, onClick: clic('Linaje'), unidad: 'aventureros', colLabel: 'Linaje',
                nota: `Porcentajes sobre los ${fmt(L.length, 0)} aventureros del filtro${sinLin ? `; ${fmt(sinLin, 0)} no tienen linaje anotado y no se cuentan en ninguna fila` : ''}. Las barras comparten la misma escala.`});
        }
        G.estandartes($('#dmEstandartes'), clasesPj.slice(0, 16).map(x => ({...x, iconoHtml: icoClase(x.label)})), {onClick: clic('Clase')});
        alturasAEscala($('#dmAlturas'), st.altSoloActivos ? L.filter(p => p.estado === 'Activo') : L);
        $('#dmAltSolo')?.addEventListener('change', e => { st.altSoloActivos = e.target.checked; alturasAEscala($('#dmAlturas'), st.altSoloActivos ? L.filter(p => p.estado === 'Activo') : L); });
        const edades = L.filter(p => p.edad != null).map(p => ({id: p.id, v: p.edad}));
        G.columnas($('#dmEdad'), cortes(edades, [0, 18, 26, 36, 51, 101, 201, 501, 100000], (a, b) => (b > 10000 ? `${a}+` : `${a}–${b - 1}`)), {onClick: clic('Edad'), ejeX: 'años', unidad: 'personajes'});
        const alturas = L.filter(p => p.altura != null).map(p => ({id: p.id, v: Math.round(p.altura * 100)}));
        if (alturas.length) {
            const mn = Math.floor(Math.min(...alturas.map(a => a.v)) / 10) * 10, mx = Math.ceil((Math.max(...alturas.map(a => a.v)) + 1) / 10) * 10;
            const bordes = []; for (let b = mn; b <= mx; b += 10) bordes.push(b);
            G.columnas($('#dmAltura'), cortes(alturas, bordes, a => a + ''), {onClick: clic('Altura (cm)'), ejeX: 'centímetros', prefijo: 'Desde ', unidad: 'personajes'});
        } else G.vacio($('#dmAltura'));
        G.cajas($('#dmAlturaL'), M.contar(L.filter(p => p.altura != null), p => p.linaje).filter(x => x.value >= 2).slice(0, 10).map(x => ({label: x.label, valores: x.ids.map(id => porId(id).altura), ids: x.ids})), {onClick: clic('Linaje')});
        barrasDe($('#dmTipo'), M.contar(L, p => p.tipoCriatura), {titulo: 'Tipo'});
        barrasDe($('#dmAmenaza'), M.contar(L, p => p.amenaza), {titulo: 'Amenaza', color: '#7a2e35'});
        const pesos = L.filter(p => p.peso != null).map(p => ({id: p.id, v: p.peso}));
        G.columnas($('#dmPeso'), cortes(pesos, [0, 40, 60, 80, 100, 150, 100000], (a, b) => (b > 10000 ? `${a}+ kg` : `${a}–${b} kg`)), {onClick: clic('Peso'), vacio: 'Ninguna hoja importada tiene peso todavía.'});
        barrasDe($('#dmAlin'), M.contar(L, p => p.hoja?.alin), {titulo: 'Alineamiento', vacio: 'Ninguna hoja importada indica alineamiento.'});
        barrasDe($('#dmTras'), M.contar(L, p => p.hoja?.tras), {titulo: 'Trasfondo', vacio: 'Ninguna hoja importada indica trasfondo.'});
        barrasDe($('#dmIdiomas'), M.contar(L.filter(p => p.hoja?.textoCompetencias), p => p.hoja.idiomas), {titulo: 'Hablan', vacio: 'Aún no hay hojas con idiomas.'});
    };

    /* ---------------------------------------------------------- Atributos */
    SECCIONES.atributos = host => {
        const L = lista().filter(p => !p.npc || st.filtros.npc);
        const a = AB.find(x => x.k === st.atributo) || AB[0];
        const con = L.filter(p => p.ab?.[a.k] != null);
        const vals = con.map(p => p.ab[a.k]);
        const r = M.resumen(vals);
        const completos = L.filter(M.abCompleto);
        const orden = con.slice().sort((x, y) => y.ab[a.k] - x.ab[a.k]);
        const top = r.n ? orden.filter(p => p.ab[a.k] >= (orden[Math.min(4, orden.length - 1)].ab[a.k])) : [];
        const bot = r.n ? orden.slice().reverse().filter(p => p.ab[a.k] <= (orden[Math.max(0, orden.length - 5)].ab[a.k])) : [];
        const medias = AB.map(x => ({x, m: M.media(completos.map(p => p.ab[x.k]))}));
        const ordenM = medias.slice().sort((p, q) => q.m - p.m);
        const perfiles = completos.map(p => ({p, f: M.perfilAtributos(p)}));
        const eq = perfiles.slice().sort((x, y) => x.f.desv - y.f.desv).slice(0, 5);
        const espc = perfiles.slice().sort((x, y) => y.f.rango - x.f.rango).slice(0, 5);
        const n20 = completos.reduce((s, p) => s + AB.filter(x => p.ab[x.k] >= 20).length, 0);
        const n10 = completos.reduce((s, p) => s + AB.filter(x => p.ab[x.k] < 10).length, 0);
        const tir = st.ds.tir;
        const propios = tir && tir.porPersonaje ? L.filter(p => tir.porPersonaje[p.id] && M.abCompleto(p)) : [];
        host.innerHTML = encabezado('III', 'Las seis características', 'Atributos', 'Puntuaciones <strong>base actuales</strong> del expediente (las que escribe el archivero o trae la hoja importada). Los objetos que suben atributos no están registrados por separado, así que aquí no hay «estadísticas efectivas» mezcladas.') + `
            <div class="est-selector" role="radiogroup" aria-label="Atributo">${AB.map(x => `<button type="button" role="radio" aria-checked="${x.k === a.k}" data-ab="${x.k}">${I.svg(x.i)}${x.n}</button>`).join('')}</div>
            <div class="est-kpis chico">
                ${kpi('Promedio', r.media, {dec: 1, icono: a.i})}${kpi('Mediana', r.mediana, {dec: 1, avanzado: true})}${kpi('Máximo', r.max, {ids: con.filter(p => p.ab[a.k] === r.max).map(p => p.id)})}${kpi('Mínimo', r.min, {ids: con.filter(p => p.ab[a.k] === r.min).map(p => p.id)})}
                ${kpi('Modificador medio', r.media == null ? null : M.media(vals.map(M.mod)), {dec: 2, avanzado: true})}${kpi('Con dato', con.length, {nota: `de ${L.length}`})}
            </div>
            <div class="est-grid">
                ${tarjeta('Duelo de héroes', '<div id="atDuelo"></div>', {icono: 'espadas', ancha: true, sub: 'Dos aventureros al azar, atributo contra atributo. ¿Quién gana?'})}
                ${tarjeta(`Distribución de ${a.n}`, '<div id="atHist"></div>', {icono: a.i, cob: cob(con.length, L.length)})}
                ${tarjeta('Distribución de modificadores', '<div id="atMod"></div>', {icono: '', avanzado: true})}
                ${tarjeta(`Mayor ${a.n}`, `<ol class="est-rank">${top.map(p => `<li>${chip(p)}<b>${p.ab[a.k]}</b><small>${M.signo(M.mod(p.ab[a.k]))}</small></li>`).join('')}</ol>`, {icono: '', sub: 'Los cinco primeros, con todos los empatados.'})}
                ${tarjeta(`Menor ${a.n}`, `<ol class="est-rank">${bot.map(p => `<li>${chip(p)}<b>${p.ab[a.k]}</b><small>${M.signo(M.mod(p.ab[a.k]))}</small></li>`).join('')}</ol>`, {icono: ''})}
                ${tarjeta(`${a.n} media por clase`, '<div id="atClase"></div>', {icono: 'espadas', sub: 'Clases con 2 o más personajes con el dato. Entre paréntesis, cuántos.'})}
                ${tarjeta(`${a.n} media por raza`, '<div id="atRaza"></div>', {icono: 'gente', avanzado: true, sub: 'Razas con 2 o más personajes con el dato.'})}
                ${tarjeta(`${a.n} media por jugador`, '<div id="atJug"></div>', {icono: 'gente', avanzado: true})}
                ${tarjeta('Los seis atributos del gremio', '<div id="atCajas"></div>', {icono: '', ancha: true, avanzado: true, cob: cob(completos.length, L.length, 'personajes con los seis atributos'), sub: `Promedio más alto: ${ordenM[0].x.n} (${fmt(ordenM[0].m)}). El más sacrificado: ${ordenM[5].x.n} (${fmt(ordenM[5].m)}).`})}
                ${tarjeta('Radar del gremio', '<div id="atRadar"></div>', {icono: 'diana', sub: 'Promedio del gremio frente a un personaje (elige uno en el comparador para ver varios).'})}
                ${tarjeta('Sumas y extremos', `<div class="est-kpis mini">${kpi('Suma media de atributos', M.media(perfiles.map(x => x.f.suma)), {dec: 1})}${kpi('Suma media de modificadores', M.media(perfiles.map(x => x.f.sumaMod)), {dec: 1})}${kpi('Atributos en 20 o más', n20, {ids: completos.filter(p => AB.some(x => p.ab[x.k] >= 20)).map(p => p.id)})}${kpi('Atributos por debajo de 10', n10, {ids: completos.filter(p => AB.some(x => p.ab[x.k] < 10)).map(p => p.id)})}</div><div id="atSuma"></div>`, {icono: '', avanzado: true})}
                ${tarjeta('Más equilibrados', `<ol class="est-rank">${eq.map(x => `<li>${chip(x.p)}<small>${AB.map(k => x.p.ab[k.k]).join(' · ')}</small></li>`).join('')}</ol>`, {icono: 'balanza', sub: 'Menor diferencia entre sus seis atributos.'})}
                ${tarjeta('Más especializados', `<ol class="est-rank">${espc.map(x => `<li>${chip(x.p)}<b>${x.f.rango}</b><small>${AB.find(k => k.k === x.f.mejor[0]).c} ${x.p.ab[x.f.mejor[0]]} / ${AB.find(k => k.k === x.f.peor[0]).c} ${x.p.ab[x.f.peor[0]]}</small></li>`).join('')}</ol>`, {icono: 'diana', sub: 'Mayor distancia entre su mejor y su peor atributo.'})}
                ${tarjeta('Atributo principal frente a suma', '<div id="atDisp"></div>', {icono: '', ancha: true, avanzado: true, sub: 'Cada punto es un personaje: a la derecha, mejor atributo más alto; arriba, más puntos en total.'})}
                ${tarjeta('Generación original frente a hoy', propios.length ? '<div id="atGen"></div>' : `<p class="est-falta">${tir && tir.disponible ? (E.logueado ? 'Ninguno de tus personajes tiene una tirada registrada vinculada.' : 'Entra con tu cuenta para ver tus tiradas.') : 'El Archivo de Tiradas todavía no está instalado en el servidor.'}</p>`, {icono: 'dado', sub: 'Solo tus personajes (o todos si eres el DM): los seis números que salieron en la tirada, ordenados, frente a los atributos actuales ordenados.'})}
            </div>`;
        $$('[data-ab]', host).forEach(b => b.addEventListener('click', () => { st.atributo = b.dataset.ab; SECCIONES.atributos(host); contarArriba(host); }));
        duelo($('#atDuelo'), completos);
        const bins = []; for (let v = Math.max(1, Math.min(3, r.min ?? 3)); v <= Math.max(20, r.max ?? 20); v++) { const ids = con.filter(p => p.ab[a.k] === v).map(p => p.id); bins.push({label: String(v), value: ids.length, ids, destacado: v >= 18}); }
        G.columnas($('#atHist'), bins, {onClick: clic(a.n), ejeX: 'puntuación', unidad: 'personajes'});
        const mods = {}; con.forEach(p => { const m = M.mod(p.ab[a.k]); (mods[m] ??= []).push(p.id); });
        G.columnas($('#atMod'), Object.keys(mods).map(Number).sort((x, y) => x - y).map(m => ({label: M.signo(m), value: mods[m].length, ids: mods[m]})), {onClick: clic('Modificador de ' + a.n), ejeX: 'modificador'});
        const media2 = (grupos, min = 2) => grupos.map(g => ({label: `${g.label} (${g.ids.length})`, value: M.media(g.ids.map(id => porId(id).ab[a.k])), ids: g.ids})).filter(g => g.ids.length >= min).sort((x, y) => y.value - x.value);
        barrasDe($('#atClase'), media2(M.contar(con, p => p.clase)), {fmt: v => fmt(v, 1), porcentaje: false, max: 20, titulo: 'Clase', compacto: true});
        barrasDe($('#atRaza'), media2(M.contar(con, p => p.raza)), {fmt: v => fmt(v, 1), porcentaje: false, max: 20, titulo: 'Raza', compacto: true, color: '#16866f'});
        barrasDe($('#atJug'), media2(M.contar(con.filter(p => p.jugador), p => p.jugador), 1).map(x => ({...x, label: nomJug(x.label.replace(/ \(\d+\)$/, '')) + x.label.match(/ \(\d+\)$/)[0], img: jugador(x.label.replace(/ \(\d+\)$/, ''))?.icono})), {fmt: v => fmt(v, 1), porcentaje: false, max: 20, titulo: 'Jugador', compacto: true, color: '#6b4fc4'});
        G.cajas($('#atCajas'), AB.map((x, i) => ({label: x.n, valores: completos.map(p => p.ab[x.k]), color: G.colorCat(i)})), {min: 3, max: Math.max(20, ...completos.flatMap(p => AB.map(x => p.ab[x.k])))});
        const prom = Object.fromEntries(medias.map(x => [x.x.k, x.m]));
        const elegido = porId(st.comparar[0]) && M.abCompleto(porId(st.comparar[0])) ? porId(st.comparar[0]) : orden[0];
        G.radar($('#atRadar'), [{label: 'Promedio del gremio', valores: prom, color: '#8c7d68', punteado: true}, ...(elegido && M.abCompleto(elegido) ? [{label: elegido.nombre, valores: elegido.ab, color: '#7a2e35'}] : [])], AB.map(x => ({key: x.k, label: x.c})), {min: 0, max: Math.max(20, ...AB.map(x => elegido?.ab?.[x.k] || 0))});
        const sumas = perfiles.map(x => ({id: x.p.id, v: x.f.suma}));
        if (sumas.length) { const mn = Math.floor(Math.min(...sumas.map(s => s.v)) / 5) * 5, mx = Math.ceil((Math.max(...sumas.map(s => s.v)) + 1) / 5) * 5; const b = []; for (let v = mn; v <= mx; v += 5) b.push(v); G.columnas($('#atSuma'), cortes(sumas, b, (x, y) => `${x}–${y - 1}`), {onClick: clic('Suma de atributos'), ejeX: 'suma de los seis', alto: 170}); }
        G.dispersion($('#atDisp'), perfiles.map(x => ({id: x.p.id, label: x.p.nombre, x: Math.max(...AB.map(k => x.p.ab[k.k])), y: x.f.suma})), {ejeX: 'mejor atributo', ejeY: 'suma de los seis', onClick: it => abrirCajon(it.label, it.ids)});
        if (propios.length) G.calor($('#atGen'), propios.map(p => ({label: p.nombre, img: p.mini})), [...Array(6)].map((_, i) => ({label: '#' + (i + 1)})).concat([{label: 'Suma tirada'}, {label: 'Suma hoy'}]), (i, k) => {
            const p = propios[i], g = tir.porPersonaje[p.id].v.slice().sort((x, y) => y - x), h = AB.map(x => p.ab[x.k]).sort((x, y) => y - x);
            if (k < 6) return {v: h[k] - g[k], texto: `${g[k]} › ${h[k]}`, tip: `Tirada ${g[k]} · hoy ${h[k]} (${M.signo(h[k] - g[k])})`};
            if (k === 6) return {v: 0, texto: String(M.suma(g)), tip: 'Suma de la tirada registrada'};
            return {v: M.suma(h) - M.suma(g), texto: String(M.suma(h)), tip: `Suma actual (${M.signo(M.suma(h) - M.suma(g))} respecto a la tirada)`};
        }, {divergente: true});
    };

    /** Duelo de héroes: dos cartas al azar comparadas atributo a atributo. */
    function duelo(host, pool, par) {
        if (pool.length < 2) { G.vacio(host, 'Hacen falta al menos dos aventureros con los seis atributos.'); return; }
        let [x, y] = par || [];
        if (!x || !y) { const i = Math.floor(Math.random() * pool.length); let j = Math.floor(Math.random() * (pool.length - 1)); if (j >= i) j++; x = pool[i]; y = pool[j]; }
        let gx = 0, gy = 0;
        const filas = AB.map(a => { const vx = x.ab[a.k], vy = y.ab[a.k]; if (vx > vy) gx++; else if (vy > vx) gy++; return {a, vx, vy}; });
        const carta = (p, lado, gana) => `<div class="est-carta ${lado}${gana ? ' gana' : ''}">
            <div class="est-carta-img">${p.retrato || p.mini ? `<img src="${esc(p.retrato || p.mini)}" alt="" loading="lazy">` : `<span>${I.svg('linaje')}</span>`}</div>
            <a href="${esc(urlPj(p.id))}" class="est-carta-nom">${esc(p.nombre)}</a><small>${esc([p.raza, p.clase, p.nivel ? 'Nv ' + p.nivel : ''].filter(Boolean).join(' · '))}</small></div>`;
        const empate = gx === gy;
        host.innerHTML = `<div class="est-duelo">
            ${carta(x, 'izq', gx > gy)}
            <div class="est-duelo-centro"><div class="est-duelo-vs">VS</div>
                <ul>${filas.map(f => `<li><b class="${f.vx > f.vy ? 'gano' : f.vx < f.vy ? 'perdio' : ''}">${f.vx}</b><span>${I.svg(f.a.i)} ${f.a.c}</span><b class="${f.vy > f.vx ? 'gano' : f.vy < f.vx ? 'perdio' : ''}">${f.vy}</b></li>`).join('')}</ul>
                <p class="est-duelo-res">${empate ? `¡Empate ${gx}–${gy}!` : `Gana <strong>${esc((gx > gy ? x : y).nombre)}</strong> ${Math.max(gx, gy)}–${Math.min(gx, gy)}`}</p></div>
            ${carta(y, 'der', gy > gx)}
        </div><p class="est-acciones est-duelo-acc"><button type="button" class="ink-button" data-duelo-otro>${I.svg('dado')} Otro duelo</button><button type="button" class="ink-button subtle" data-duelo-cmp>${I.svg('balanza')} Llevarlos al comparador</button></p>`;
        $('[data-duelo-otro]', host).addEventListener('click', () => duelo(host, pool));
        $('[data-duelo-cmp]', host).addEventListener('click', () => { st.comparar = [x.id, y.id]; ir('comparador'); });
    }

    /* ---------------------------------------------------------- Combate y magia */
    SECCIONES.combate = host => {
        const L = lista(), crit = st.ds.base.criterios;
        const H = L.filter(p => p.hoja);
        const met = [['pg', 'Puntos de golpe máximos', 'corazon'], ['ca', 'Clase de armadura', 'escudo'], ['ini', 'Iniciativa', 'reloj'], ['vel', 'Velocidad (pies)', 'bota'], ['pp', 'Percepción pasiva', 'ojo']];
        const magia = L.map(p => ({p, m: M.magiaDe(p, crit)}));
        const tiposMag = {completa: 'Lanzador completo', media: 'Medio lanzador', pacto: 'Magia de pacto', ninguna: 'Sin lanzamiento propio', desconocida: 'Clase desconocida'};
        const roles = L.map(p => ({p, r: M.roles(p, crit)}));
        const listaConj = M.contar(H.filter(p => p.hoja.magia?.lista?.length), p => p.hoja.magia.lista.map(x => x.replace(/\s*\(.*?\)\s*/g, '').trim()));
        const armas = M.contar(H.filter(p => p.hoja.atq?.length), p => p.hoja.atq.map(x => x.n));
        const danos = {}, tipos = {contundente: /contund|bludg/i, cortante: /cortan|slash/i, perforante: /perfor|pierc/i, fuego: /fuego|fire/i, frío: /fr[ií]o|cold/i, rayo: /rayo|relamp|lightn/i, ácido: /[aá]cido|acid/i, veneno: /veneno|poison/i, necrótico: /necr/i, radiante: /radian/i, psíquico: /ps[ií]q/i, trueno: /trueno|thunder/i, fuerza: /\bfuerza\b|force/i};
        H.forEach(p => (p.hoja.atq || []).forEach(x => Object.entries(tipos).forEach(([t, re]) => { if (re.test(x.d)) { (danos[t] ??= new Set()).add(p.id); } })));
        const cds = L.map(p => {
            if (p.hoja?.magia?.cd) return {p, cd: p.hoja.magia.cd, fuente: 'hoja'};
            const m = M.magiaDe(p, crit);
            if (!m.aptitud || m.multiclase || !p.nivel || p.ab?.[m.aptitud] == null || ['ninguna', 'desconocida'].includes(m.tipo)) return null;
            return {p, cd: 8 + M.bonComp(p.nivel) + M.mod(p.ab[m.aptitud]), fuente: 'calculada'};
        }).filter(Boolean);
        const maxConj = L.map(p => { const m = M.magiaDe(p, crit); if (m.multiclase || !p.nivel || ['ninguna', 'desconocida'].includes(m.tipo)) return null; return {p, n: M.nivelConjuroMax(m.tipo, p.nivel)}; }).filter(Boolean);
        host.innerHTML = encabezado('IV', 'Capacidades', 'Combate y magia', `Los números de combate salen de las <strong>hojas importadas</strong> (PDF): hoy ${H.length} de ${L.length} personajes del filtro tienen una. La magia se deduce de la clase con las reglas de 5e cuando falta la hoja; lo calculado se marca como tal.`) + `
            <div class="est-grid">
                ${met.map(([k, t, i]) => tarjeta(t, `<div id="cb-${k}"></div>`, {icono: i, cob: cob(H.filter(p => p.hoja[k] != null).length, L.length)})).join('')}
                ${tarjeta('Puntos de golpe por nivel', '<div id="cbPgNivel"></div>', {icono: 'corazon', avanzado: true, sub: 'PG máximos divididos por el nivel (hoja + nivel conocidos).'})}
                ${tarjeta('Salvaciones', '<div id="cbSal"></div>', {icono: 'escudo', ancha: true, avanzado: true, sub: 'Bonificador de cada salvación; en negrita las competentes.', cob: cob(H.filter(p => p.hoja.sal).length, L.length)})}
                ${tarjeta('Armas en las hojas', '<div id="cbArmas"></div>', {icono: 'espadas', cob: cob(H.filter(p => p.hoja.atq?.length).length, L.length)})}
                ${tarjeta('Tipos de daño', '<div id="cbDano"></div>', {icono: 'llama', sub: 'Leídos del texto de daño de cada ataque.'})}
                ${tarjeta('Tipo de lanzador', '<div id="cbMag"></div>', {icono: 'orbe', sub: 'Por la clase (tabla de 5e). Subclases como Caballero Arcano no se registran.', cob: cob(magia.filter(x => x.m.tipo !== 'desconocida').length, L.length)})}
                ${tarjeta('Característica mágica', '<div id="cbApt"></div>', {icono: 'estrella', avanzado: true})}
                ${tarjeta('CD de salvación de conjuros', '<div id="cbCd"></div>', {icono: 'diana', avanzado: true, sub: 'De la hoja; si no, 8 + competencia + modificador (marcada «calculada»).', cob: cob(cds.length, magia.filter(x => !['ninguna', 'desconocida'].includes(x.m.tipo)).length, 'lanzadores')})}
                ${tarjeta('Nivel de conjuro más alto', '<div id="cbMax"></div>', {icono: '', sub: 'Según la tabla de su clase y su nivel (solo clase única).'})}
                ${tarjeta('Conjuros más conocidos', '<div id="cbConj"></div>', {icono: 'pergamino', cob: cob(H.filter(p => p.hoja.magia?.lista?.length).length, L.length, 'personajes'), sub: 'Listas de conjuros de las hojas importadas.'})}
                ${tarjeta('Especialización del gremio', `<div class="est-roles">${(crit.roles || []).map(rol => {
                    const ok = roles.filter(x => x.r.find(y => y.id === rol.id)?.ok), ins = roles.filter(x => x.r.find(y => y.id === rol.id)?.insuficiente);
                    return `<button type="button" class="est-rol" data-rol="${esc(rol.id)}"><span class="est-rol-ico">${I.svg(rol.icono) || I.svg('estrella')}</span><strong>${esc(rol.nombre)}</strong><b>${ok.length}</b><small>${ins.length ? `+${ins.length} sin datos suficientes` : '&nbsp;'}</small></button>`;
                }).join('')}</div><p class="est-mini-nota">Cada función suma puntos por clase, atributos, habilidades y conjuros; hace falta llegar al umbral, así que la clase sola no basta. <button type="button" class="est-link" id="verCriterios">Ver y editar los criterios</button></p>`, {icono: 'bandera', ancha: true, sub: 'Primera línea, daño, control, curación, apoyo, exploración, negociación e infiltración.'})}
                ${tarjeta('Resistencias, inmunidades y vulnerabilidades', '<p class="est-falta">La hoja PDF no tiene un campo propio para esto y ningún módulo lo registra. Ver «Historia › Lo que falta registrar».</p>', {icono: 'escudo'})}
            </div>`;
        met.forEach(([k, t]) => barrasDe($('#cb-' + k), H.filter(p => p.hoja[k] != null).sort((a, b) => b.hoja[k] - a.hoja[k]).slice(0, 12).map(p => ({label: p.nombre, value: p.hoja[k], ids: [p.id], img: p.mini})), {porcentaje: false, fmt: v => (k === 'ini' ? M.signo(v) : fmt(v, 0)), titulo: t, compacto: true, color: '#7a2e35', vacio: 'Ninguna hoja importada lo tiene.'}));
        barrasDe($('#cbPgNivel'), H.filter(p => p.hoja.pg && p.nivel).map(p => ({label: p.nombre, value: p.hoja.pg / p.nivel, ids: [p.id], img: p.mini, sub: `nivel ${p.nivel}`})).sort((a, b) => b.value - a.value), {porcentaje: false, fmt: v => fmt(v, 1), compacto: true, vacio: 'Hace falta hoja y nivel.'});
        const conSal = H.filter(p => p.hoja.sal);
        G.calor($('#cbSal'), conSal.map(p => ({label: p.nombre, img: p.mini})), AB.map(a => ({label: a.c})), (i, k) => {
            const s = conSal[i].hoja.sal[AB[k].k];
            return s && s.v != null ? {v: s.v, texto: M.signo(s.v), marca: !!s.c, tip: `${M.signo(s.v)}${s.c ? ' · competente' : ''}`} : {v: null};
        }, {vacio: 'Sin hojas con salvaciones.'});
        barrasDe($('#cbArmas'), armas.slice(0, 15), {titulo: 'Usan', compacto: true});
        barrasDe($('#cbDano'), Object.entries(danos).map(([t, s]) => ({label: t, value: s.size, ids: [...s]})).sort((a, b) => b.value - a.value), {titulo: 'Daño', colores: true});
        G.dona($('#cbMag'), Object.entries(tiposMag).map(([k, t], i) => ({label: t, value: magia.filter(x => x.m.tipo === k).length, ids: magia.filter(x => x.m.tipo === k).map(x => x.p.id), color: ['#6b4fc4', '#2f6fb8', '#b8487a', '#8c7d68', '#cfc2a3'][i]})), {centro: 'aventureros', onClick: clic('Lanzador')});
        barrasDe($('#cbApt'), M.contar(magia.filter(x => x.m.aptitud), x => AB.find(a => a.k === x.m.aptitud)?.n).map(x => x), {titulo: 'Usa'});
        const cdBins = {}; cds.forEach(x => { (cdBins[x.cd] ??= []).push(x); });
        G.columnas($('#cbCd'), Object.keys(cdBins).map(Number).sort((a, b) => a - b).map(v => ({label: String(v), value: cdBins[v].length, ids: cdBins[v].map(x => x.p.id), nota: `${cdBins[v].filter(x => x.fuente === 'hoja').length} de hoja, ${cdBins[v].filter(x => x.fuente === 'calculada').length} calculadas`})), {onClick: clic('CD de conjuros'), ejeX: 'CD', vacio: 'Hace falta nivel y atributos de los lanzadores.'});
        const mx = {}; maxConj.forEach(x => { (mx[x.n] ??= []).push(x.p.id); });
        G.columnas($('#cbMax'), Object.keys(mx).map(Number).sort((a, b) => a - b).map(v => ({label: v ? 'Nv ' + v : 'Ninguno', value: mx[v].length, ids: mx[v]})), {onClick: clic('Nivel de conjuro'), vacio: 'Hace falta el nivel de los lanzadores.'});
        barrasDe($('#cbConj'), listaConj.slice(0, 16), {titulo: 'Conocen', compacto: true, vacio: 'Ninguna hoja importada trae lista de conjuros.'});
        $$('[data-rol]', host).forEach(b => b.addEventListener('click', () => {
            const id = b.dataset.rol, rol = crit.roles.find(r => r.id === id);
            const ok = roles.filter(x => x.r.find(y => y.id === id)?.ok);
            abrirCajon(rol.nombre, ok.map(x => x.p.id), `${ok.length} personajes · ${rol.explicacion || ''}`);
            const filas = $$('.est-cajon-fila', $('#cajonLista'));
            filas.forEach((f, i) => { const r = ok[i]?.r.find(y => y.id === id); if (r) f.querySelector('.est-cajon-info').textContent = r.razones.join(' · '); });
        }));
        $('#verCriterios')?.addEventListener('click', abrirCriterios);
    };

    /* ---------------------------------------------------------- Habilidades */
    SECCIONES.habilidades = host => {
        const L = lista(), habs = Object.keys(st.ds.base.habilidades || {});
        const H = L.filter(p => p.hoja?.hab);
        const sinHoja = L.filter(p => !p.hoja?.hab);
        const h = habs.includes(st.habilidad) ? st.habilidad : habs[0];
        const pericia = (p, n) => { const x = p.hoja.hab[n]; const ab = st.ds.base.habilidades[n]; const b = p.hoja.bc ?? M.bonComp(p.nivel); if (!x?.c || x.v == null || b == null || p.ab?.[ab] == null) return false; return x.v >= M.mod(p.ab[ab]) + 2 * b; };
        const filas = habs.map(n => {
            const con = H.filter(p => p.hoja.hab[n]?.v != null);
            const vals = con.map(p => p.hoja.hab[n].v);
            const r = M.resumen(vals);
            return {n, con, r, comp: con.filter(p => p.hoja.hab[n].c), per: con.filter(p => pericia(p, n)), mejor: con.filter(p => p.hoja.hab[n].v === r.max), peor: con.filter(p => p.hoja.hab[n].v === r.min)};
        });
        const herr = M.contar(H.filter(p => p.hoja.comp?.length), p => p.hoja.comp);
        const idi = M.contar(H.filter(p => p.hoja.textoCompetencias), p => p.hoja.idiomas);
        const sel = filas.find(f => f.n === h);
        host.innerHTML = encabezado('V', 'Las 18 habilidades', 'Habilidades y competencias', `Salen de las hojas importadas: ${H.length} de ${L.length} personajes del filtro. La pericia se <em>deduce</em> cuando el bonificador llega a modificador + 2 × competencia.`) + `
            <div class="est-grid">
                ${tarjeta('Mapa de calor del gremio', `<div id="hbCalor"></div>${sinHoja.length ? `<details class="est-faltan"${sinHoja.length <= 40 ? ' open' : ''}><summary>Faltan ${sinHoja.length}: personajes sin hoja importada (o sin habilidades en ella)</summary><p class="est-mini-nota">Clic en uno para abrir su folio e importar su ficha.</p>${chips(sinHoja.map(p => p.id), 60)}</details>` : ''}`, {icono: '', ancha: true, cob: cob(H.length, L.length, 'personajes', sinHoja.map(p => p.id), 'Sin hoja importada'), sub: 'Filas: personajes con hoja · columnas: habilidades. El color es el bonificador; las cifras subrayadas son competencias.'})}
                ${tarjeta('Qué domina el gremio', '<div id="hbComp"></div>', {icono: 'libro', sub: 'Cuántos son competentes en cada habilidad (de los que tienen hoja).'})}
                ${tarjeta('Buscar al mejor en…', `<label class="est-sel-hab">Habilidad <select id="hbSel">${habs.map(n => `<option${n === h ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
                    ${sel ? `<div class="est-kpis mini">${kpi('Promedio', sel.r.media, {dec: 1})}${kpi('Mejor', sel.r.max == null ? null : M.signo(sel.r.max), {ids: sel.mejor.map(p => p.id)})}${kpi('Peor', sel.r.min == null ? null : M.signo(sel.r.min), {ids: sel.peor.map(p => p.id)})}${kpi('Competentes', sel.comp.length, {ids: sel.comp.map(p => p.id)})}${kpi('Con pericia', sel.per.length, {ids: sel.per.map(p => p.id), nota: 'deducida'})}</div>
                    <ol class="est-rank">${sel.con.slice().sort((a, b) => b.hoja.hab[h].v - a.hoja.hab[h].v).slice(0, 8).map(p => `<li>${chip(p)}<b>${M.signo(p.hoja.hab[h].v)}</b><small>${p.hoja.hab[h].c ? (pericia(p, h) ? 'pericia' : 'competente') : ''}</small></li>`).join('')}</ol><div id="hbDist"></div>` : ''}`, {icono: 'lupa'})}
                ${tarjeta('Resumen por habilidad', `<div class="est-tabla-scroll"><table class="est-tabla"><thead><tr><th>Habilidad</th><th>Atrib.</th><th>Media</th><th>Mejor</th><th>Peor</th><th>Compet.</th><th>Pericia</th></tr></thead><tbody>${filas.map(f => `<tr><th scope="row">${esc(f.n)}</th><td>${esc((st.ds.base.habilidades[f.n] || '').toUpperCase())}</td><td>${fmt(f.r.media)}</td><td>${f.r.max == null ? '—' : M.signo(f.r.max) + ' · ' + esc(f.mejor.map(p => p.corto).slice(0, 2).join(', '))}</td><td>${f.r.min == null ? '—' : M.signo(f.r.min)}</td><td>${f.comp.length}</td><td>${f.per.length}</td></tr>`).join('')}</tbody></table></div>`, {icono: '', ancha: true, avanzado: true})}
                ${tarjeta('Armas, armaduras y herramientas', '<div id="hbHerr"></div>', {icono: 'martillo', sub: 'Reconocidas en el texto de competencias de la hoja. Las poco frecuentes son las de abajo.'})}
                ${tarjeta('Idiomas conocidos', '<div id="hbIdi"></div>', {icono: 'pergamino'})}
            </div>`;
        G.calor($('#hbCalor'), H.map(p => ({label: p.nombre, img: p.mini})), habs.map(n => ({label: n})), (i, k) => {
            const x = H[i].hoja.hab[habs[k]];
            return x && x.v != null ? {v: x.v, texto: M.signo(x.v), marca: !!x.c, tip: `${M.signo(x.v)}${x.c ? (pericia(H[i], habs[k]) ? ' · pericia' : ' · competente') : ''}`, ids: [H[i].id]} : {v: null};
        }, {onClick: it => abrirCajon('Personaje', it.ids), vacio: 'Ninguna hoja importada tiene habilidades.', completo: true});
        barrasDe($('#hbComp'), filas.map(f => ({label: f.n, value: f.comp.length, ids: f.comp.map(p => p.id)})).sort((a, b) => b.value - a.value), {titulo: 'Competentes en', compacto: true, color: '#16866f', porcentaje: false, max: Math.max(1, H.length)});
        $('#hbSel')?.addEventListener('change', e => { st.habilidad = e.target.value; SECCIONES.habilidades(host); });
        if (sel && sel.con.length) { const b = {}; sel.con.forEach(p => { (b[p.hoja.hab[h].v] ??= []).push(p.id); }); G.columnas($('#hbDist'), Object.keys(b).map(Number).sort((x, y) => x - y).map(v => ({label: M.signo(v), value: b[v].length, ids: b[v]})), {onClick: clic(h), alto: 150}); }
        barrasDe($('#hbHerr'), herr, {titulo: 'Competencia', compacto: true, vacio: 'Ninguna hoja menciona competencias reconocibles.'});
        barrasDe($('#hbIdi'), idi, {titulo: 'Hablan', compacto: true, vacio: 'Ninguna hoja menciona idiomas.'});
    };

    /* ---------------------------------------------------------- Economía */
    SECCIONES.economia = host => {
        const eco = st.ds.eco;
        if (!eco) { host.innerHTML = '<div class="est-error">No se pudo leer la Banca.</div>'; return; }
        const C = ctx(), L = lista().filter(p => C.eco.has(p.id));
        const saldos = L.map(p => C.eco.get(p.id).saldo);
        const r = M.resumen(saldos), total = M.suma(saldos);
        const orden = L.slice().sort((a, b) => C.eco.get(b.id).saldo - C.eco.get(a.id).saldo);
        const top10 = orden.slice(0, Math.max(1, Math.ceil(orden.length * .1)));
        const g = M.gini(saldos);
        const ids = new Set(L.map(p => p.id));
        const meses = Object.keys(eco.mensual).sort();
        const serie = k => meses.map(m => (eco.mensual[m][k] || 0) / 100);
        let acc = 0;
        const acumulado = meses.map(m => { acc += Object.values(eco.mensual[m]).reduce((s, v) => s + v, 0); return acc / 100; });
        const ahorro = L.map(p => { const e = C.eco.get(p.id); const entra = e.inicial + e.ingresos + e.recibido; return entra > 0 && e.mov >= 3 ? {p, v: (e.saldo / entra) * 100, e} : null; }).filter(Boolean).sort((a, b) => b.v - a.v);
        host.innerHTML = encabezado('VI', 'Banca Digital', 'Economía del gremio', `Dinero <strong>disponible</strong> = saldo actual en la Banca. <strong>Ingresos acumulados</strong> = todo lo que entró después del saldo inicial (recompensas, ventas y abonos). Las transferencias entre personajes, los cambios de moneda y los ajustes de fusiones no crean dinero. 1 pp = 10 po = 100 pl = 1000 pc.`) + `
            <div class="est-kpis">
                ${kpi('Dinero en circulación', total / 100, {u: 'po', icono: 'monedas', nota: `entre ${L.length} personajes con cuenta`})}
                ${kpi('Promedio por personaje', r.media == null ? null : r.media / 100, {u: 'po', dec: 0})}
                ${kpi('Mediana', r.mediana == null ? null : r.mediana / 100, {u: 'po', dec: 0, nota: 'la mitad tiene menos que esto', avanzado: true})}
                ${kpi('El más rico', orden[0] ? orden[0].nombre : '—', {ids: orden[0] ? [orden[0].id] : null, nota: orden[0] ? po(C.eco.get(orden[0].id).saldo) : ''})}
                ${kpi('Menor patrimonio', orden.length ? po(r.min) : '—', {ids: orden.filter(p => C.eco.get(p.id).saldo === r.min).map(p => p.id), nota: orden.length ? `${orden.filter(p => C.eco.get(p.id).saldo === r.min).length} personaje(s)` : ''})}
                ${kpi('Concentración (Gini)', g, {dec: 2, nota: '0 = todos igual · 1 = uno lo tiene todo', avanzado: true})}
                ${kpi('En manos del 10 % más rico', total ? (M.suma(top10.map(p => C.eco.get(p.id).saldo)) / total) * 100 : null, {u: '%', dec: 0, ids: top10.map(p => p.id)})}
                ${kpi('Transferencias', eco.transferencias.filter(t => ids.has(t.de) || ids.has(t.a)).length, {nota: po(M.suma(eco.transferencias.filter(t => ids.has(t.de) || ids.has(t.a)).map(t => t.c)))})}
            </div>
            <p class="est-cuadre avanzado">${eco.cuadre.cuadran === eco.cuadre.conMovimientos ? I.svg('check') : I.svg('alerta')} Comprobación: en ${eco.cuadre.cuadran} de ${eco.cuadre.conMovimientos} cuentas la suma de los movimientos da exactamente el saldo.</p>
            <div class="est-grid">
                ${tarjeta('La cámara del tesoro', '<div id="ecTesoro"></div>', {icono: 'corona', ancha: true, sub: 'Los diez aventureros con más oro en la Banca: cada moneda es parte de su fortuna.'})}
                ${tarjeta('Los más ricos', '<div id="ecRicos"></div>', {icono: 'corona', avanzado: true})}
                ${tarjeta('Distribución de la riqueza', '<div id="ecDist"></div>', {icono: '', avanzado: true, sub: 'Cuántos personajes hay en cada tramo de saldo.'})}
                ${tarjeta('Curva de Lorenz', '<div id="ecLorenz"></div>', {icono: '', avanzado: true, sub: 'Qué parte del dinero (vertical) tiene la parte más pobre del gremio (horizontal). Cuanto más lejos de la diagonal, más desigual.'})}
                ${tarjeta('Riqueza por jugador', '<div id="ecJug"></div>', {icono: 'gente'})}
                ${tarjeta('Riqueza por clase', '<div id="ecClase"></div>', {icono: 'espadas', avanzado: true, sub: 'Promedio por personaje de cada clase.'})}
                ${tarjeta('Riqueza por estado', '<div id="ecEstado"></div>', {icono: '', sub: 'El oro de los caídos y retirados sigue guardado en la Banca.'})}
                ${tarjeta('Evolución del dinero del gremio', '<div id="ecEvol"></div>', {icono: 'grafica', ancha: true, sub: 'Suma acumulada de todos los movimientos, mes a mes (todo el gremio, sin filtros).'})}
                ${tarjeta('Entradas y salidas por mes', '<div id="ecMes"></div>', {icono: '', ancha: true, sub: 'Sin transferencias internas, cambios de moneda ni saldos iniciales.'})}
                ${tarjeta('Mayores ingresos individuales', `<ol class="est-mov">${eco.mayoresIngresos.filter(m => ids.has(m.id)).slice(0, 8).map(m => `<li>${chip(porId(m.id))}<b class="pos">+${esc(po(m.c))}</b><small>${esc(m.f)} · ${esc(m.motivo || '—')}</small></li>`).join('') || '<li>—</li>'}</ol>`, {icono: ''})}
                ${tarjeta('Mayores gastos individuales', `<ol class="est-mov">${eco.mayoresGastos.filter(m => ids.has(m.id)).slice(0, 8).map(m => `<li>${chip(porId(m.id))}<b class="neg">${esc(po(m.c))}</b><small>${esc(m.f)} · ${esc(m.motivo || '—')}</small></li>`).join('') || '<li>—</li>'}</ol>`, {icono: ''})}
                ${tarjeta('Los que más gastan', '<div id="ecGastan"></div>', {icono: 'jarra'})}
                ${tarjeta('Los que más ahorran', '<div id="ecAhorran"></div>', {icono: 'cofre', avanzado: true, sub: 'Saldo actual ÷ todo lo que le entró (inicial + ingresos + transferencias recibidas). Con 3 o más movimientos.'})}
                ${tarjeta('Recompensas de misiones cobradas', '<div id="ecMision"></div>', {icono: 'espadas', sub: 'Pagos automáticos de la Banca con motivo «Recompensa de misión».'})}
                ${tarjeta('Tiendas con más ventas', '<div id="ecTiendas"></div>', {icono: 'bolsa', sub: 'Compras al instante y Tienda del Gremio (todo el gremio).'})}
                ${tarjeta('Objetos más comprados', '<div id="ecObj"></div>', {icono: 'bolsa'})}
                ${tarjeta('Transferencias entre personajes', `<ol class="est-mov">${eco.transferencias.filter(t => ids.has(t.de) || ids.has(t.a)).slice(-10).reverse().map(t => `<li>${chip(porId(t.de))}<span class="est-flecha">${I.svg('der')}</span>${chip(porId(t.a))}<b>${esc(po(t.c))}</b><small>${esc(t.f)}</small></li>`).join('') || '<li>Ninguna registrada.</li>'}</ol>`, {icono: 'monedas', sub: 'Las 10 más recientes. No cuentan como dinero nuevo.'})}
            </div>`;
        G.tesoros($('#ecTesoro'), orden.slice(0, 10).map(p => ({label: p.corto || p.nombre, value: C.eco.get(p.id).saldo, img: p.mini, ids: [p.id]})), {fmt: po, onClick: it => abrirCajon(it.label, it.ids)});
        barrasDe($('#ecRicos'), orden.slice(0, 12).map(p => ({label: p.nombre, value: C.eco.get(p.id).saldo, ids: [p.id], img: p.mini})), {fmt: po, total, compacto: true, color: '#b8860b'});
        const tramos = [0, 1, 1000, 10000, 50000, 100000, 500000, 1e12];
        G.columnas($('#ecDist'), cortes(L.map(p => ({id: p.id, v: C.eco.get(p.id).saldo})), tramos, (a, b) => { const k = v => (v >= 100000 ? v / 100000 + 'k' : String(v / 100)); return a === 0 ? '0' : a === 1 ? '<10' : b > 1e11 ? `${k(a)}+` : `${k(a)}–${k(b)}`; }), {onClick: clic('Saldo'), ejeX: 'saldo (po)'});
        const lz = M.lorenz(saldos);
        G.lineas($('#ecLorenz'), [{label: 'Gremio', puntos: lz.map(x => x.y * 100), color: '#b8860b'}, {label: 'Igualdad perfecta', puntos: lz.map(x => x.x * 100), color: '#8c7d68', punteado: true}], lz.map(x => fmt(x.x * 100, 0) + ' %'), {ymin: 0, ymax: 100, area: false, fmt: v => fmt(v, 1) + ' %', alto: 220});
        const sumaPor = (f) => M.contar(L, f).map(x => ({label: x.label, value: M.suma(x.ids.map(id => C.eco.get(id).saldo)), ids: x.ids}));
        barrasDe($('#ecJug'), sumaPor(p => p.jugador).map(x => ({...x, label: nomJug(x.label), img: jugador(x.label)?.icono})).sort((a, b) => b.value - a.value), {fmt: po, compacto: true, color: '#b8860b'});
        barrasDe($('#ecClase'), M.contar(L, p => p.clase).filter(x => x.value >= 2).map(x => ({label: `${x.label} (${x.value})`, value: M.media(x.ids.map(id => C.eco.get(id).saldo)), ids: x.ids})).sort((a, b) => b.value - a.value), {fmt: po, compacto: true, porcentaje: false});
        barrasDe($('#ecEstado'), sumaPor(p => p.estado).map(x => ({...x, color: st.ds.base.estados?.[x.label]})), {fmt: po});
        G.lineas($('#ecEvol'), [{label: 'Dinero total del gremio', puntos: acumulado, color: '#b8860b'}], meses.map(etMes), {area: true, fmt: v => fmt(v, 0) + ' po', ejeFmt: v => fmt(v, 0)});
        G.lineas($('#ecMes'), [
            {label: 'Abonos y otros ingresos', puntos: serie('ingreso'), color: '#3f7f1f'},
            {label: 'Recompensas de misión', puntos: serie('mision'), color: '#2f6fb8'},
            {label: 'Gastos', puntos: serie('gasto').map(v => -v), color: '#b8302f'},
            {label: 'Compras en tiendas', puntos: serie('tienda').map(v => -v), color: '#c8561e'},
        ], meses.map(etMes), {fmt: v => fmt(v, 0) + ' po', ymin: 0});
        barrasDe($('#ecGastan'), L.map(p => ({p, v: C.eco.get(p.id).gastos})).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 10).map(x => ({label: x.p.nombre, value: x.v, ids: [x.p.id], img: x.p.mini})), {fmt: po, compacto: true, color: '#b8302f', vacio: 'Nadie ha gastado todavía.'});
        barrasDe($('#ecAhorran'), ahorro.slice(0, 10).map(x => ({label: x.p.nombre, value: x.v, ids: [x.p.id], img: x.p.mini, sub: po(x.e.saldo)})), {fmt: v => fmt(v, 0) + ' %', compacto: true, porcentaje: false, color: '#16866f', vacio: 'Hace falta historial de movimientos.'});
        barrasDe($('#ecMision'), L.map(p => ({p, v: C.eco.get(p.id).mision})).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 10).map(x => ({label: x.p.nombre, value: x.v, ids: [x.p.id], img: x.p.mini})), {fmt: po, compacto: true, color: '#2f6fb8', vacio: 'Todavía no hay recompensas pagadas por la Banca.'});
        G.barras($('#ecTiendas'), eco.tiendas.map(t => ({label: t.tienda, value: t.c, sub: `${t.n} compras`})), {fmt: po, compacto: true, colores: true, vacio: 'Aún no hay compras registradas.'});
        G.barras($('#ecObj'), eco.objetosComprados.map(o => ({label: o.objeto, value: o.n})), {compacto: true, fmt: v => fmt(v, 0) + ' veces', vacio: 'Aún no hay compras registradas.'});
    };
    const etMes = m => { const [y, mm] = m.split('-'); return new Date(+y, +mm - 1, 15).toLocaleDateString('es-CL', {month: 'short', year: '2-digit'}); };

    /* ---------------------------------------------------------- Inventario */
    SECCIONES.inventario = host => {
        const inv = st.ds.inv;
        if (!inv || inv.bloqueado) { host.innerHTML = encabezado('VII', 'Inventario', 'Inventario y patrimonio', '') + `<div class="est-bloqueo"><span>${I.svg('candado')}</span><p>${esc(inv?.motivo || 'No se pudo leer el Inventario.')}</p>${E.logueado ? '' : `<a class="ink-button" href="${esc(E.base)}login.php?next=${encodeURIComponent(location.pathname + location.hash)}">Entrar</a>`}</div>`; return; }
        const g = inv.gremio, C = ctx();
        const L = lista().filter(p => C.inv.porPj.has(p.id) || C.inv.visibles.has(p.id));
        const vis = L.filter(p => C.inv.visibles.has(p.id));
        const fila = p => C.inv.porPj.get(p.id) || {filas: 0, unidades: 0, distintos: new Set(), magicos: 0, pociones: 0, valor: 0, sinValor: 0, cat: {}};
        const pat = vis.map(p => { const f = fila(p); const s = C.eco?.get(p.id)?.saldo ?? null; return {p, f, s, total: (s ?? 0) + f.valor}; });
        host.innerHTML = encabezado('VII', 'Inventario', 'Inventario y patrimonio', `El Inventario es privado. Los <strong>totales del gremio</strong> no dicen de quién es cada cosa; el <strong>detalle por personaje</strong> solo muestra ${inv.admin ? 'todo (eres el DM)' : 'tus personajes y los que te dieron acceso'}. Cada objeto cuenta una vez, esté equipado o guardado.`) + `
            <div class="est-kpis">
                ${kpi('Objetos registrados', g.unidades, {icono: 'llave', nota: `${g.filas} filas en ${g.personajes} inventarios`})}
                ${kpi('Objetos distintos', g.distintos, {icono: ''})}
                ${kpi('Exclusivos de un personaje', g.exclusivos, {icono: '', nota: 'no se nombran'})}
                ${kpi('Objetos mágicos', g.magicos, {icono: 'orbe'})}
                ${kpi('Pociones', g.pociones, {icono: 'pocion'})}
                ${kpi('Consumibles', g.consumibles, {icono: 'jarra'})}
                ${kpi('Equipados ahora', g.equipados, {icono: 'escudo'})}
                ${kpi('Valor conocido', g.valor / 100, {u: 'po', dec: 0, nota: `${g.conValor} con precio · ${g.sinValor} de valor desconocido`})}
            </div>
            <div class="est-grid">
                ${tarjeta('Por categoría', '<div id="ivCat"></div>', {icono: '', sub: 'Unidades de cada categoría del Inventario (todo el gremio).'})}
                ${tarjeta('Por rareza', '<div id="ivRar"></div>', {icono: 'gema', sub: inv.rarezasDisponibles ? 'Rareza del compendio Wikidot cuando el nombre coincide.' : 'El compendio Wikidot no está instalado: no se puede saber la rareza.'})}
                ${tarjeta('Objetos más frecuentes', '<div id="ivFrec"></div>', {icono: 'estrella', sub: 'Solo los que tienen 2 o más personajes (así no se revela de quién es nada).'})}
                ${tarjeta('Inventarios más grandes', '<div id="ivTop"></div>', {icono: 'bolsa', cob: cob(vis.length, L.length, 'inventarios que puedes ver')})}
                ${tarjeta('Más objetos mágicos', '<div id="ivMag"></div>', {icono: 'orbe'})}
                ${tarjeta('Patrimonio estimado', '<div id="ivPat"></div>', {icono: 'cofre', ancha: true, sub: 'Saldo de la Banca + valor de catálogo de los objetos con precio conocido (tiendas y Armas y Armaduras). Los objetos sin precio se cuentan aparte, nunca como 0.'})}
            </div>`;
        G.treemap($('#ivCat'), Object.entries(g.categorias).map(([k, v]) => ({label: k, value: v})), {fmt: v => fmt(v, 0) + ' u.'});
        G.barras($('#ivRar'), Object.entries(g.rarezas).map(([k, v]) => ({label: k, value: v})), {colores: true, compacto: true, vacio: 'No hay objetos mágicos con rareza conocida.'});
        G.barras($('#ivFrec'), g.nombres.slice(0, 15).map(n => ({label: n.n, value: n.pj, sub: `${n.q} u.`, nota: n.mag ? 'mágico' : n.cat})), {fmt: v => fmt(v, 0) + ' pj', compacto: true, color: '#6b4fc4', porcentaje: false, vacio: 'Ningún objeto lo tienen dos personajes.'});
        barrasDe($('#ivTop'), vis.map(p => ({label: p.nombre, value: fila(p).unidades, ids: [p.id], img: p.mini, sub: `${fila(p).distintos.size} distintos`})).filter(x => x.value).sort((a, b) => b.value - a.value).slice(0, 10), {compacto: true, fmt: v => fmt(v, 0) + ' u.', porcentaje: false, vacio: 'No puedes ver ningún inventario con objetos.'});
        barrasDe($('#ivMag'), vis.map(p => ({label: p.nombre, value: fila(p).magicos, ids: [p.id], img: p.mini})).filter(x => x.value).sort((a, b) => b.value - a.value).slice(0, 10), {compacto: true, porcentaje: false, color: '#6b4fc4', vacio: 'Ningún inventario visible tiene objetos mágicos.'});
        G.apiladas($('#ivPat'), pat.filter(x => x.total > 0).sort((a, b) => b.total - a.total).slice(0, 14).map(x => ({label: x.p.nombre + (x.f.sinValor ? ` (+${x.f.sinValor} sin precio)` : ''), partes: {banca: {value: (x.s ?? 0) / 100, ids: [x.p.id], label: 'Banca'}, objetos: {value: x.f.valor / 100, ids: [x.p.id], label: 'Objetos'}}})),
            [{key: 'banca', label: 'Dinero en la Banca (po)', color: '#b8860b'}, {key: 'objetos', label: 'Objetos con precio (po)', color: '#6b4fc4'}], {onClick: it => abrirCajon(it.label, it.ids), vacio: 'Sin datos de patrimonio visibles.'});
    };

    /* ---------------------------------------------------------- Misiones */
    SECCIONES.misiones = host => {
        const mis = st.ds.mis;
        if (!mis || !mis.instaladas) { host.innerHTML = encabezado('VIII', 'Tablón', 'Misiones', '') + '<p class="est-falta">El registro de misiones no está instalado.</p>'; return; }
        const C = ctx(), L = lista(), ids = new Set(L.map(p => p.id));
        const ms = mis.misiones;
        const por = k => ms.filter(m => M.estadoMision(m.estado) === k);
        const exito = por('exito').length, fracaso = por('fracaso').length;
        const conP = ms.filter(m => m.p.some(x => x.id));
        const pagos = (mis.pagos || []).filter(p => ids.has(p.id));
        const recPorPj = {}; pagos.forEach(p => { recPorPj[p.id] = (recPorPj[p.id] || 0) + p.c; });
        const pj = L.filter(p => C.mis.porPj.has(p.id)).map(p => ({p, r: C.mis.porPj.get(p.id)}));
        const min = Number(st.ds.base.criterios.salon?.muestra_minima_misiones || 3);
        const pares = [...C.mis.pares.values()].filter(x => ids.has(x.a) && ids.has(x.b)).sort((a, b) => b.n - a.n);
        const conMis = pj.map(x => x.p).sort((a, b) => C.mis.porPj.get(b.id).n - C.mis.porPj.get(a.id).n).slice(0, 18);
        const tipos = M.contar(ms.map(m => ({id: String(m.id), t: (m.tipo || '').split(/\s*[-–·/]\s*/)[0].trim() || null})), x => x.t);
        const activos = L.filter(p => p.estado === 'Activo' && C.mis.porPj.has(p.id));
        let nunca = 0; for (let i = 0; i < activos.length; i++) for (let j = i + 1; j < activos.length; j++) if (!C.mis.pares.has([activos[i].id, activos[j].id].sort().join('|'))) nunca++;
        const jugs = [...new Set(L.map(p => p.jugador).filter(Boolean))];
        const coinJ = (a, b) => ms.filter(m => { const js = new Set(m.p.map(x => porId(x.id)?.jugador).filter(Boolean)); return js.has(a) && js.has(b); });
        const clasesJuntas = new Map();
        ms.forEach(m => { const cl = [...new Set(m.p.map(x => x.clase || porId(x.id)?.clase).filter(c => c && M.fold(c) !== 'multiclase'))].sort(); for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) { const k = cl[i] + ' + ' + cl[j]; clasesJuntas.set(k, (clasesJuntas.get(k) || 0) + 1); } });
        const fechas = {}, fechaIds = {}; ms.forEach(m => { if (m.fecha) { fechas[m.fecha] = (fechas[m.fecha] || 0) + 1; (fechaIds[m.fecha] ??= []).push(...m.p.map(x => x.id).filter(Boolean)); } });
        const durac = ms.filter(m => m.cerrada && m.creada).map(m => (Date.parse(m.cerrada) - Date.parse(m.creada)) / 86400000).filter(d => d >= 0);
        const comp = ms.filter(m => m.p.length).map(m => m.p.length);
        host.innerHTML = encabezado('VIII', 'Tablón y Archivo de Misiones', 'Misiones y trayectoria', `Cada porcentaje indica cuántas misiones usa. «Éxito» = Completada; «fracaso» = Fallida; «abandonada» = Cancelada. El tiempo es el que pasó en el tablón (fechas de la web), no el del mundo.`) + `
            <div class="est-kpis">
                ${kpi('Misiones registradas', ms.length, {icono: 'pergamino'})}
                ${kpi('Completadas', exito, {icono: 'check', clase: 'activo'})}
                ${kpi('Fallidas', fracaso, {icono: 'cerrar', clase: 'muerto'})}
                ${kpi('Canceladas', por('abandonada').length, {icono: ''})}
                ${kpi('En curso', por('curso').length, {icono: 'reloj'})}
                ${kpi('Publicadas sin empezar', por('pendiente').length, {icono: 'bandera'})}
                ${kpi('Porcentaje de éxito', exito + fracaso ? (exito / (exito + fracaso)) * 100 : null, {u: '%', dec: 0, nota: `con ${exito + fracaso} misiones terminadas`})}
                ${kpi('Participantes por misión', comp.length ? M.media(comp) : null, {dec: 1, nota: `en ${comp.length} misiones con participantes`})}
                ${kpi('Recompensas pagadas', M.suma(pagos.map(p => p.c)) / 100, {u: 'po', dec: 0, nota: `${pagos.length} pagos de la Banca`})}
                ${kpi('Días en el tablón', durac.length ? M.media(durac) : null, {dec: 0, nota: `media de ${durac.length} misiones cerradas`})}
            </div>
            <div class="est-grid">
                ${tarjeta('Suerte del gremio', '<div id="msMedidor"></div>', {icono: 'dado', sub: 'De las misiones terminadas, cuántas salieron bien.'})}
                ${tarjeta('Por estado', '<div id="msEst"></div>', {icono: ''})}
                ${tarjeta('Por tipo', '<div id="msTipo"></div>', {icono: 'bandera', sub: 'Primera palabra del tipo («Investigación - Roleo» cuenta como Investigación).'})}
                ${tarjeta('Más participación', '<div id="msPart"></div>', {icono: 'bandera'})}
                ${tarjeta('Mejor porcentaje de éxito', '<div id="msExito"></div>', {icono: 'copa', sub: `Solo con ${min} o más misiones terminadas (se puede cambiar en «Cómo se calcula»).`})}
                ${tarjeta('Más recompensas cobradas', '<div id="msRec"></div>', {icono: 'monedas'})}
                ${tarjeta('Más compañeros distintos', '<div id="msComp"></div>', {icono: 'jarra'})}
                ${tarjeta('Matriz de coincidencias', '<div id="msMatriz"></div>', {icono: '', ancha: true, sub: `Misiones compartidas entre cada par (los ${conMis.length} personajes con más misiones del filtro). Pares activos que nunca coincidieron: ${nunca}.`})}
                ${tarjeta('Parejas más frecuentes', `<ol class="est-mov">${pares.slice(0, 10).map(x => `<li>${chip(porId(x.a))}<span class="est-flecha">${I.svg('mas')}</span>${chip(porId(x.b))}<b>${x.n}</b><small>${x.fin ? `${fmt((x.exito / x.fin) * 100, 0)} % de éxito en ${x.fin} terminadas` : 'sin misiones terminadas'}</small></li>`).join('') || '<li>Aún no hay pares.</li>'}</ol>`, {icono: 'mascaras'})}
                ${tarjeta('Jugadores que coinciden', '<div id="msJug"></div>', {icono: 'gente', ancha: true, avanzado: true, sub: 'Misiones en las que aparecen personajes de ambos jugadores.'})}
                ${tarjeta('Clases que suelen ir juntas', '<div id="msClases"></div>', {icono: 'espadas'})}
                ${tarjeta('Calendario de misiones', '<div id="msCal"></div>', {icono: 'calendario', ancha: true, sub: 'Fecha anotada en cada misión.'})}
                ${tarjeta('Primera y última misión', `<div class="est-tabla-scroll"><table class="est-tabla"><thead><tr><th>Personaje</th><th>Misiones</th><th>Primera</th><th>Última</th><th>Racha actual</th></tr></thead><tbody>${pj.sort((a, b) => b.r.n - a.r.n).slice(0, 20).map(x => `<tr><th scope="row">${chip(x.p)}</th><td>${x.r.n}</td><td>${esc(x.r.primera || '—')}</td><td>${esc(x.r.ultima || '—')}</td><td>${x.r.racha}</td></tr>`).join('')}</tbody></table></div>`, {icono: 'reloj', ancha: true, avanzado: true})}
            </div>`;
        G.medidor($('#msMedidor'), exito + fracaso ? (exito / (exito + fracaso)) * 100 : null, {unidad: ' %', titulo: 'Misiones con éxito', detalle: `${exito} completadas de ${exito + fracaso} terminadas`, nota: `${exito} completadas · ${fracaso} fallidas`, vacio: 'Aún no hay misiones terminadas.'});
        barrasDe($('#msEst'), ['exito', 'fracaso', 'abandonada', 'curso', 'pendiente'].map((k, i) => ({label: {exito: 'Completada', fracaso: 'Fallida', abandonada: 'Cancelada', curso: 'En curso', pendiente: 'Publicada'}[k], value: por(k).length, color: ['#3f7f1f', '#b8302f', '#8c7d68', '#2f6fb8', '#b8860b'][i], ids: [...new Set(por(k).flatMap(m => m.p.map(x => x.id).filter(Boolean)))]})), {titulo: 'Participantes'});
        G.barras($('#msTipo'), tipos.map(t => ({label: t.label, value: t.value})), {colores: true, compacto: true});
        barrasDe($('#msPart'), pj.slice().sort((a, b) => b.r.n - a.r.n).slice(0, 10).map(x => ({label: x.p.nombre, value: x.r.n, ids: [x.p.id], img: x.p.mini, sub: `${x.r.exito} con éxito`})), {compacto: true, porcentaje: false});
        barrasDe($('#msExito'), pj.filter(x => x.r.terminadas >= min).map(x => ({label: x.p.nombre, value: (x.r.exito / x.r.terminadas) * 100, ids: [x.p.id], img: x.p.mini, sub: `${x.r.exito}/${x.r.terminadas}`})).sort((a, b) => b.value - a.value).slice(0, 10), {fmt: v => fmt(v, 0) + ' %', porcentaje: false, max: 100, compacto: true, color: '#3f7f1f', vacio: `Nadie tiene todavía ${min} misiones terminadas.`});
        barrasDe($('#msRec'), Object.entries(recPorPj).map(([id, c]) => ({label: porId(id)?.nombre || id, value: c, ids: [id], img: porId(id)?.mini})).sort((a, b) => b.value - a.value).slice(0, 10), {fmt: po, compacto: true, color: '#b8860b', vacio: 'La Banca no ha pagado recompensas automáticas todavía.'});
        barrasDe($('#msComp'), pj.map(x => ({label: x.p.nombre, value: x.r.comp.size, ids: [x.p.id, ...x.r.comp.keys()], img: x.p.mini})).sort((a, b) => b.value - a.value).slice(0, 10), {compacto: true, porcentaje: false, color: '#16866f'});
        G.calor($('#msMatriz'), conMis.map(p => ({label: p.nombre, img: p.mini})), conMis.map(p => ({label: p.corto})), (i, k) => {
            if (i === k) return {v: null, vacio: '—'};
            const x = C.mis.pares.get([conMis[i].id, conMis[k].id].sort().join('|'));
            return x ? {v: x.n, ids: [x.a, x.b], texto: String(x.n), tip: `${x.n} misiones juntos${x.fin ? ` · ${fmt((x.exito / x.fin) * 100, 0)} % éxito (${x.fin} terminadas)` : ''}`} : {v: null, vacio: '·', titulo: 'Nunca juntos'};
        }, {onClick: it => abrirCajon('Pareja', it.ids), diagonal: true});
        G.calor($('#msJug'), jugs.map(j => ({label: nomJug(j), img: jugador(j)?.icono})), jugs.map(j => ({label: nomJug(j)})), (i, k) => {
            if (i === k) return {v: null, vacio: '—'};
            const n = coinJ(jugs[i], jugs[k]).length;
            return n ? {v: n, texto: String(n), tip: `${n} misiones con personajes de ambos`} : {v: null, vacio: '·'};
        });
        G.barras($('#msClases'), [...clasesJuntas.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => ({label: k, value: v})), {compacto: true, fmt: v => fmt(v, 0) + ' misiones', porcentaje: false});
        G.calendario($('#msCal'), fechas, {unidad: 'misiones', ids: fechaIds, onClick: it => abrirCajon('Misiones del ' + it.label, it.ids)});
    };

    /* ---------------------------------------------------------- Relaciones */
    SECCIONES.relaciones = host => {
        const rel = st.ds.rel;
        if (!rel) { host.innerHTML = '<div class="est-error">No se pudieron leer las relaciones.</div>'; return; }
        const C = ctx(), L = lista(), ids = new Set(L.map(p => p.id));
        const V = rel.vinculos;
        st.vinculos ??= new Set(Object.keys(V));
        const R = rel.relaciones.filter(r => ids.has(r.a) && ids.has(r.b) && st.vinculos.has(r.v));
        const grado = {}; R.forEach(r => { grado[r.a] = (grado[r.a] || 0) + 1; grado[r.b] = (grado[r.b] || 0) + 1; });
        const nodos = [...new Set(R.flatMap(r => [r.a, r.b]))].map(id => porId(id)).filter(Boolean);
        const grupos = M.componentes(nodos.map(p => p.id), R);
        const inter = M.intermediacion(nodos.map(p => p.id), R);
        const puentes = [...inter.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8);
        const sin = L.filter(p => !C.rel.has(p.id));
        const cruz = R.filter(r => porId(r.a)?.jugador && porId(r.b)?.jugador && porId(r.a).jugador !== porId(r.b).jugador);
        const top = (f) => L.map(p => ({p, v: f(C.rel.get(p.id))})).filter(x => x.v).sort((a, b) => b.v - a.v).slice(0, 8);
        host.innerHTML = encabezado('IX', 'Lazos entre aventureros', 'Relaciones y red social', `Cada lazo de «Relaciones» une a dos personajes y vale para los dos (el sistema no guarda lazos de una sola dirección ni intensidad). Un personaje sin lazos <em>registrados</em> no significa que no tenga ninguno.`) + `
            <div class="est-chips est-vinc" role="group" aria-label="Tipos de vínculo">${Object.entries(V).map(([k, [n, c]]) => `<label class="est-chip" style="--c:${esc(c)}"><input type="checkbox" value="${esc(k)}"${st.vinculos.has(k) ? ' checked' : ''}><span>${esc(n)} (${rel.relaciones.filter(r => r.v === k && ids.has(r.a) && ids.has(r.b)).length})</span></label>`).join('')}</div>
            <div class="est-kpis">
                ${kpi('Lazos registrados', R.length, {icono: 'red'})}
                ${kpi('Personajes con lazos', nodos.length, {ids: nodos.map(p => p.id)})}
                ${kpi('Sin lazos registrados', sin.length, {ids: sin.map(p => p.id), nota: 'falta información, no ausencia real'})}
                ${kpi('Entre jugadores distintos', cruz.length, {nota: R.length ? fmt((cruz.length / R.length) * 100, 0) + ' % de los lazos' : ''})}
                ${kpi('Grupos conectados', grupos.length, {nota: grupos[0] ? `el mayor reúne ${grupos[0].length}` : ''})}
            </div>
            <div class="est-grid">
                ${tarjeta('Red de relaciones', '<div id="rlRed"></div><div class="est-red-panel" id="rlSel"><p>Toca un retrato para ver sus lazos. Puedes arrastrar los nodos.</p></div>', {icono: 'red', ancha: true})}
                ${tarjeta('Más lazos', '<div id="rlMas"></div>', {icono: 'estrella'})}
                ${tarjeta('Más amistades y alianzas', '<div id="rlAmi"></div>', {icono: 'corazon'})}
                ${tarjeta('Más rivalidades y enemistades', '<div id="rlRiv"></div>', {icono: 'espadas'})}
                ${tarjeta('Puentes entre grupos', puentes.length ? `<ol class="est-rank">${puentes.map(([id, v]) => `<li>${chip(porId(id))}<b>${fmt(v, 1)}</b></li>`).join('')}</ol>` : '<p class="est-vacio-txt">La red es tan pequeña que nadie hace de puente.</p>', {icono: 'red', sub: 'Intermediación: cuántos caminos entre otros personajes pasan por él.'})}
                ${tarjeta('Grupos estrechamente relacionados', grupos.length ? grupos.slice(0, 6).map((g, i) => `<div class="est-grupo"><h4>Grupo ${i + 1} · ${g.length} personajes</h4>${chips(g, 10)}</div>`).join('') : '<p class="est-vacio-txt">Ninguno.</p>', {icono: 'mascaras'})}
                ${tarjeta('Tipos de vínculo', '<div id="rlTipos"></div>', {icono: 'floron', sub: 'El texto libre de cada lazo y su categoría.'})}
            </div>`;
        $$('.est-vinc input', host).forEach(i => i.addEventListener('change', () => { i.checked ? st.vinculos.add(i.value) : st.vinculos.delete(i.value); SECCIONES.relaciones(host); }));
        G.red($('#rlRed'), nodos.map(p => ({id: p.id, label: p.nombre, img: p.mini, grado: grado[p.id], sub: nomJug(p.jugador), color: '#a9741f'})), R.map(r => ({a: r.a, b: r.b, color: V[r.v]?.[1], texto: `${V[r.v]?.[0] || r.v}${r.tipo && r.tipo !== V[r.v]?.[0] ? ' · «' + r.tipo + '»' : ''}`})), {
            vacio: 'No hay lazos con estos filtros.',
            onSelect: n => {
                const panel = $('#rlSel');
                if (!n) { panel.innerHTML = '<p>Toca un retrato para ver sus lazos.</p>'; return; }
                const e = R.filter(r => r.a === n.id || r.b === n.id);
                panel.innerHTML = `<h4>${chip(porId(n.id))}</h4><ul>${e.map(r => { const o = r.a === n.id ? r.b : r.a; return `<li><i style="background:${esc(V[r.v]?.[1])}"></i>${chip(porId(o))}<small>${esc(V[r.v]?.[0] || r.v)}${r.tipo ? ' · ' + esc(r.tipo) : ''}</small></li>`; }).join('')}</ul>`;
            },
        });
        barrasDe($('#rlMas'), top(r => r?.n).map(x => ({label: x.p.nombre, value: x.v, ids: [x.p.id, ...C.rel.get(x.p.id).con.map(c => c.id)], img: x.p.mini})), {compacto: true, porcentaje: false});
        barrasDe($('#rlAmi'), top(r => (r?.por.amistad || 0) + (r?.por.aliados || 0)).map(x => ({label: x.p.nombre, value: x.v, ids: [x.p.id], img: x.p.mini})), {compacto: true, porcentaje: false, color: '#4f9a4c', vacio: 'Ninguna amistad registrada.'});
        barrasDe($('#rlRiv'), top(r => (r?.por.rivalidad || 0) + (r?.por.enemistad || 0)).map(x => ({label: x.p.nombre, value: x.v, ids: [x.p.id], img: x.p.mini})), {compacto: true, porcentaje: false, color: '#b83a33', vacio: 'Ninguna rivalidad registrada.'});
        G.barras($('#rlTipos'), M.contar(R.map((r, i) => ({id: i, t: `${V[r.v]?.[0] || r.v} · ${r.tipo}`})), x => x.t).map(x => ({label: x.label, value: x.value})), {compacto: true, porcentaje: false});
    };

    /* ---------------------------------------------------------- Jugadores */
    SECCIONES.jugadores = host => {
        const C = ctx(), L = lista(), B = st.ds.base;
        const tir = st.ds.tir;
        const fichas = B.jugadores.map(j => {
            const pj = L.filter(p => p.jugador === j.id);
            const todos = B.personajes.filter(p => p.jugador === j.id);
            const ab = AB.map(a => ({a, m: M.media(pj.map(p => p.ab?.[a.k]))})).filter(x => x.m != null).sort((x, y) => y.m - x.m);
            const misiones = new Set(); let ex = 0, fin = 0;
            pj.forEach(p => C.mis?.porPj.get(p.id)?.misiones.forEach(m => misiones.add(m.id)));
            (st.ds.mis?.misiones || []).filter(m => misiones.has(m.id)).forEach(m => { const e = M.estadoMision(m.estado); if (e === 'exito') ex++; if (e === 'exito' || e === 'fracaso') fin++; });
            const fav = f => M.contar(pj, f)[0];
            const riqueza = C.eco ? M.suma(pj.map(p => C.eco.get(p.id)?.saldo)) : null;
            const magicos = C.inv ? M.suma(pj.filter(p => C.inv.visibles.has(p.id)).map(p => C.inv.porPj.get(p.id)?.magicos || 0)) : null;
            const verMag = C.inv && pj.some(p => C.inv.visibles.has(p.id));
            const div = pj.length ? new Set(pj.map(p => p.clase).filter(Boolean)).size + new Set(pj.map(p => p.raza).filter(Boolean)).size : 0;
            return {j, pj, todos, ab, misiones: misiones.size, ex, fin, fav, riqueza, magicos: verMag ? magicos : null, div,
                niv: M.media(pj.map(p => p.nivel)), act: pj.filter(p => p.estado === 'Activo').length, ret: pj.filter(p => p.estado === 'Retirado').length, muertos: pj.filter(p => p.estado === 'Muerto').length,
                tiradas: tir?.porJugador?.[j.id] || null};
        }).filter(f => f.todos.length);
        const sel = fichas.find(f => f.j.id === st.jugadorSel);
        const tarjetaJ = f => `<button type="button" class="est-jug${st.jugadoresCmp.includes(f.j.id) ? ' marcado' : ''}" data-jug="${esc(f.j.id)}" style="--bg:${esc(f.j.fondo || '#22402F')}">
            <span class="est-jug-ava">${f.j.icono ? `<img src="${esc(f.j.icono)}" alt="" loading="lazy">` : I.svg('gente')}</span>
            <strong>${esc(f.j.nombre)}</strong>${f.j.activo ? '' : '<small class="est-antiguo">antiguo jugador</small>'}
            <span class="est-jug-n">${f.pj.length} personaje${f.pj.length === 1 ? '' : 's'}${f.pj.length !== f.todos.length ? ` <small>(de ${f.todos.length})</small>` : ''}</span>
            <span class="est-jug-est"><i class="a">${f.act} activo${f.act === 1 ? '' : 's'}</i><i class="r">${f.ret} retirado${f.ret === 1 ? '' : 's'}</i><i class="m">${f.muertos} caído${f.muertos === 1 ? '' : 's'}</i></span></button>`;
        host.innerHTML = encabezado('X', 'Quién juega a quién', 'Estadísticas por jugador', 'Toca un jugador para ver su ficha; marca varios con «Comparar» para ponerlos lado a lado. Los grupos de la Banca (NPC, Muertos, Personajes Fuera) no son jugadores y no salen aquí.') + `
            <div class="est-jugadores">${fichas.map(tarjetaJ).join('')}</div>
            <div id="jgDetalle">${sel ? detalleJugador(sel, C) : '<p class="est-vacio-txt">Elige un jugador.</p>'}</div>
            ${st.jugadoresCmp.length >= 2 ? tarjeta('Comparar jugadores', '<div id="jgCmp"></div><div id="jgRadar"></div>', {icono: 'balanza', ancha: true}) : ''}`;
        $$('[data-jug]', host).forEach(b => b.addEventListener('click', () => { st.jugadorSel = b.dataset.jug; SECCIONES.jugadores(host); $('#jgDetalle')?.scrollIntoView({behavior: 'smooth', block: 'start'}); }));
        $$('[data-jug-cmp]', host).forEach(b => b.addEventListener('click', () => { const id = b.dataset.jugCmp; st.jugadoresCmp = st.jugadoresCmp.includes(id) ? st.jugadoresCmp.filter(x => x !== id) : [...st.jugadoresCmp, id].slice(-4); SECCIONES.jugadores(host); }));
        if (sel) {
            const hist = sel.todos.filter(p => p.primera).sort((a, b) => a.primera.f.localeCompare(b.primera.f));
            const meses = [...new Set(hist.map(p => p.primera.f.slice(0, 7)))].sort();
            let acc = 0;
            G.lineas($('#jgHist'), [{label: 'Personajes registrados', puntos: meses.map(m => (acc += hist.filter(p => p.primera.f.startsWith(m)).length)), color: '#7a2e35'}], meses.map(etMes), {alto: 160, area: true, vacio: 'Todos sus personajes aparecen el mismo mes.'});
            barrasDe($('#jgClases'), M.contar(sel.pj, p => p.clase), {compacto: true, titulo: 'Clase', colores: true});
            if (sel.ab.length) G.radar($('#jgRadarUno'), [{label: 'Promedio del gremio', valores: Object.fromEntries(AB.map(a => [a.k, M.media(L.map(p => p.ab?.[a.k]))])), color: '#8c7d68', punteado: true}, {label: sel.j.nombre, valores: Object.fromEntries(sel.ab.map(x => [x.a.k, x.m])), color: '#2f6fb8'}], AB.map(a => ({key: a.k, label: a.c})), {min: 8, max: 20});
        }
        const cmp = fichas.filter(f => st.jugadoresCmp.includes(f.j.id));
        if (cmp.length >= 2) {
            const filas = [['Personajes', f => f.pj.length], ['Activos', f => f.act], ['Caídos', f => f.muertos], ['Nivel promedio', f => f.niv, 1], ['Clase favorita', f => f.fav(p => p.clase)?.label || '—'], ['Raza favorita', f => f.fav(p => p.raza)?.label || '—'], ['Atributo favorito', f => f.ab[0]?.a.n || '—'], ['Atributo sacrificado', f => f.ab[f.ab.length - 1]?.a.n || '—'], ['Riqueza conjunta', f => (f.riqueza == null ? '—' : po(f.riqueza))], ['Misiones', f => f.misiones], ['Éxito', f => (f.fin ? fmt((f.ex / f.fin) * 100, 0) + ' %' : '—')], ['Diversidad (clases + razas distintas)', f => f.div]];
            $('#jgCmp').innerHTML = `<div class="est-tabla-scroll"><table class="est-tabla est-cmp-tabla"><thead><tr><th></th>${cmp.map(f => `<th>${esc(f.j.nombre)}</th>`).join('')}</tr></thead><tbody>${filas.map(([n, g, d]) => `<tr><th scope="row">${esc(n)}</th>${cmp.map(f => { const v = g(f); return `<td>${typeof v === 'number' ? fmt(v, d ?? 0) : esc(v)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
            G.radar($('#jgRadar'), cmp.filter(f => f.ab.length === 6).map((f, i) => ({label: f.j.nombre, valores: Object.fromEntries(f.ab.map(x => [x.a.k, x.m])), color: G.colorCat(i)})), AB.map(a => ({key: a.k, label: a.c})), {min: 8, max: 20});
        }
    };
    function detalleJugador(f, C) {
        const clase = f.fav(p => p.clase), raza = f.fav(p => p.raza);
        const propio = E.admin || E.jugador === f.j.id;
        const tiradasUrl = st.ds.tir?.pagina && propio ? `${E.base}tiradas/${E.admin && E.jugador !== f.j.id ? '?jugador=' + encodeURIComponent(f.j.id) : ''}` : '';
        return tarjeta(f.j.nombre, `<div class="est-jug-det">
            <div class="est-kpis mini">
                ${kpi('Personajes creados', f.todos.length, {ids: f.todos.map(p => p.id)})}${kpi('Activos', f.act, {ids: f.pj.filter(p => p.estado === 'Activo').map(p => p.id)})}${kpi('Retirados', f.ret)}${kpi('Caídos', f.muertos, {ids: f.pj.filter(p => p.estado === 'Muerto').map(p => p.id)})}
                ${kpi('Nivel promedio', f.niv, {dec: 1, nota: `${f.pj.filter(p => p.nivel).length} con nivel`})}${kpi('Clase favorita', clase ? clase.label : '—', {nota: clase ? `${clase.value} personajes` : ''})}${kpi('Raza favorita', raza ? raza.label : '—', {nota: raza ? `${raza.value} personajes` : ''})}${kpi('Subclase más usada', 'Sin registrar')}
                ${kpi('Atributo favorito', f.ab[0] ? f.ab[0].a.n : '—', {nota: f.ab[0] ? 'media ' + fmt(f.ab[0].m) : ''})}${kpi('Atributo sacrificado', f.ab.length ? f.ab[f.ab.length - 1].a.n : '—', {nota: f.ab.length ? 'media ' + fmt(f.ab[f.ab.length - 1].m) : ''})}
                ${kpi('Riqueza conjunta', f.riqueza == null ? '—' : po(f.riqueza))}${kpi('Misiones', f.misiones, {nota: f.fin ? `${fmt((f.ex / f.fin) * 100, 0)} % de éxito (${f.fin} terminadas)` : 'ninguna terminada'})}
                ${kpi('Objetos mágicos', f.magicos == null ? 'Privado' : f.magicos, {nota: f.magicos == null ? 'solo su dueño o el DM' : ''})}${kpi('Diversidad', f.div, {nota: 'clases + razas distintas'})}
                ${f.tiradas ? kpi('Tiradas registradas', f.tiradas.n, {nota: `suma media ${fmt(f.tiradas.media)}`}) : ''}
            </div>
            <div class="est-dos"><div><h4>Clases que juega</h4><div id="jgClases"></div></div><div><h4>Sus atributos frente al gremio</h4><div id="jgRadarUno"></div></div></div>
            <h4>Incorporación de personajes</h4><div id="jgHist"></div>
            <h4>Sus personajes</h4>${chips(f.todos.map(p => p.id), 40)}
            <p class="est-acciones">${tiradasUrl ? `<a class="ink-button subtle" href="${esc(tiradasUrl)}">${I.svg('dado')} Archivo de Tiradas</a>` : ''}
            <button type="button" class="ink-button subtle" data-jug-cmp="${esc(f.j.id)}">${st.jugadoresCmp.includes(f.j.id) ? I.svg('check') + ' En la comparación' : I.svg('balanza') + ' Comparar'}</button></p></div>`, {icono: 'gente', ancha: true, sub: f.j.activo ? '' : 'Antiguo jugador'});
    }

    /* ---------------------------------------------------------- Historia */
    SECCIONES.historia = host => {
        const L = lista(), B = st.ds.base, h = st.ds.hist || {}, eco = st.ds.eco, mis = st.ds.mis;
        const todasF = [...L.map(p => p.primera?.f).filter(Boolean), ...(mis?.misiones || []).map(m => m.fecha).filter(Boolean)].sort();
        if (!todasF.length) { host.innerHTML = encabezado('XI', 'Crónica de los registros', 'Historia', '') + '<p class="est-falta">Sin fechas registradas.</p>'; return; }
        const hoy = new Date().toISOString().slice(0, 7);
        const desde = st.histDesde || todasF[0].slice(0, 7), hasta = st.histHasta || hoy;
        const meses = []; for (let d = new Date(desde + '-15'); d.toISOString().slice(0, 7) <= hasta; d.setMonth(d.getMonth() + 1)) meses.push(d.toISOString().slice(0, 7));
        const en = (f, m) => f && f.slice(0, 7) === m;
        const nuevos = meses.map(m => L.filter(p => en(p.primera?.f, m)).length);
        let acc = L.filter(p => p.primera && p.primera.f.slice(0, 7) < desde).length;
        const acum = nuevos.map(n => (acc += n));
        const jugMes = meses.map(m => new Set(L.filter(p => en(p.primera?.f, m)).map(p => p.jugador).concat((mis?.misiones || []).filter(x => en(x.fecha, m)).flatMap(x => x.p.map(q => porId(q.id)?.jugador))).filter(Boolean)).size);
        let accE = 0; const mesesEco = Object.keys(eco?.mensual || {}).sort();
        const riq = {}; mesesEco.forEach(m => { accE += Object.values(eco.mensual[m]).reduce((s, v) => s + v, 0); riq[m] = accE / 100; });
        let ultimo = null; const riqSerie = meses.map(m => { if (riq[m] != null) ultimo = riq[m]; return m < (mesesEco[0] || '9999') ? null : ultimo; });
        const misComp = meses.map(m => (mis?.misiones || []).filter(x => en(x.fecha, m) && M.estadoMision(x.estado) === 'exito').length);
        const misTot = meses.map(m => (mis?.misiones || []).filter(x => en(x.fecha, m)).length);
        const ids = new Set(L.map(p => p.id));
        const niv = (h.niveles || []).filter(x => ids.has(x.id));
        const nivMes = meses.map(m => { const ult = new Map(); niv.filter(x => x.f.slice(0, 7) <= m).forEach(x => ult.set(x.id, x.n)); return ult.size ? M.media([...ult.values()]) : null; });
        const nivN = meses.map(m => new Set(niv.filter(x => x.f.slice(0, 7) <= m).map(x => x.id)).size);
        let accM = 0; const mag = meses.map(m => (accM += (h.magicos || []).filter(x => en(x.f, m)).reduce((s, x) => s + x.q, 0)));
        const clasesTop = M.contar(L, p => p.clase).slice(0, 5).map(x => x.label);
        let accC = {}; const clasesSerie = clasesTop.map((c, i) => ({label: c, color: G.colorCat(i), puntos: meses.map(m => (accC[c] = (accC[c] || 0) + L.filter(p => p.clase === c && en(p.primera?.f, m)).length))}));
        const faltan = [
            ['Subclase', 'Distribución de subclases, subclases únicas, magia de Caballero Arcano / Embaucador Arcano.', 'PersonajePerfil.Subclase (texto)'],
            ['Gremio o facción', 'Filtro por gremio, riqueza por gremio, gremios representados, Per-Favore frente a Eclipse.', 'PersonajePerfil.Faccion (texto) o tabla PersonajeFaccion'],
            ['Fecha de cambio de estado', 'Fallecimientos y retiros por periodo, vida media de un aventurero.', 'PersonajeCambio ya guarda cambios; falta incluir «Estado» en la versión'],
            ['Fecha de incorporación en la campaña', 'Antigüedad real (anterior al 9-ago-2026) y fechas del mundo.', 'PersonajePerfil.FechaIngreso + año del mundo (DR)'],
            ['Lugar de origen, deidad', 'Origen y religión del gremio.', 'PersonajePerfil.Origen, PersonajePerfil.Deidad'],
            ['Resistencias, inmunidades, vulnerabilidades', 'Defensas del gremio.', 'Campo de la hoja o del expediente'],
            ['Dificultad y resultado de la misión', 'Misiones por dificultad, derrotas por personaje.', 'Mision.Dificultad; MisionPersonaje.Resultado'],
            ['Rareza en el Inventario', 'Distribución exacta por rareza (hoy solo si el nombre coincide con Wikidot).', 'InventarioItem.Rareza'],
            ['Nivel y hoja de todos', `Hoy solo ${B.personajes.filter(p => p.nivel).length} expedientes tienen nivel y ${B.fuentes?.hojas ?? '—'} hoja importada.`, 'Rellenar el nivel en Archivos e importar las hojas PDF (ya existe)'],
        ];
        host.innerHTML = encabezado('XI', 'Crónica de los registros', 'Historia de la campaña', 'Solo se dibuja lo que tiene fecha guardada: nada se reconstruye a partir de los valores de hoy. Las fechas son las de la web (cuándo se anotó algo), no las del calendario de Faerûn.') + `
            <div class="est-periodo"><label>Desde <input type="month" id="hsDesde" value="${esc(desde)}"></label><label>Hasta <input type="month" id="hsHasta" value="${esc(hasta)}"></label><button type="button" class="ink-button subtle" id="hsReset">Todo</button></div>
            <div class="est-grid">
                ${tarjeta('Personajes registrados', '<div id="hsPj"></div>', {icono: 'floron', ancha: true, sub: 'Acumulado según la primera huella de cada personaje en la web.'})}
                ${tarjeta('Incorporaciones por mes', '<div id="hsNuevos"></div>', {icono: 'mas'})}
                ${tarjeta('Jugadores con actividad', '<div id="hsJug"></div>', {icono: 'gente', sub: 'Jugadores con un personaje nuevo o una misión ese mes.'})}
                ${tarjeta('Nivel promedio', '<div id="hsNivel"></div>', {icono: 'estrella', sub: 'Con el último nivel conocido de cada personaje (versiones del expediente y niveles anotados en misiones).', cob: cob(new Set(niv.map(x => x.id)).size, L.length, 'personajes con historial de nivel')})}
                ${tarjeta('Riqueza del gremio', '<div id="hsRiq"></div>', {icono: 'monedas', sub: 'Todo el gremio (la Banca suma todos sus movimientos).'})}
                ${tarjeta('Misiones por mes', '<div id="hsMis"></div>', {icono: 'pergamino'})}
                ${tarjeta('Clases más jugadas a lo largo del tiempo', '<div id="hsClases"></div>', {icono: 'espadas', ancha: true})}
                ${tarjeta('Objetos mágicos', '<div id="hsMag"></div>', {icono: 'orbe', sub: 'Solo los que siguen en algún inventario (los gastados no dejan rastro).'})}
                ${h.tiradas?.length ? tarjeta('Tiradas de estadísticas', '<div id="hsTir"></div>', {icono: 'dado'}) : ''}
                ${tarjeta('Fallecimientos y retiros por periodo', '<p class="est-falta">La web guarda el estado actual pero no la fecha en que cambió: no se puede saber cuándo cayó cada uno sin inventarlo.</p>', {icono: 'cruz'})}
                ${tarjeta('Lo que falta registrar', `<p>Para poder calcular más cosas sin tocar el historial existente (cambios solo aditivos, con migración y respaldo):</p><div class="est-tabla-scroll"><table class="est-tabla"><thead><tr><th>Dato</th><th>Qué permitiría</th><th>Dónde guardarlo</th></tr></thead><tbody>${faltan.map(f => `<tr><th scope="row">${esc(f[0])}</th><td>${esc(f[1])}</td><td><code>${esc(f[2])}</code></td></tr>`).join('')}</tbody></table></div>`, {icono: 'pluma', ancha: true})}
                ${tarjeta('Notas sobre las fechas', `<ul class="est-notas">${(h.notas || []).map(n => `<li>${esc(n)}</li>`).join('')}</ul>`, {icono: '', avanzado: true})}
            </div>`;
        const et = meses.map(etMes);
        G.lineas($('#hsPj'), [{label: 'Personajes registrados', puntos: acum, color: '#7a2e35'}], et, {area: true});
        G.columnas($('#hsNuevos'), meses.map((m, i) => ({label: et[i], value: nuevos[i], ids: L.filter(p => en(p.primera?.f, m)).map(p => p.id)})), {onClick: clic('Incorporados'), alto: 180});
        G.columnas($('#hsJug'), meses.map((m, i) => ({label: et[i], value: jugMes[i]})), {unidad: 'jugadores', alto: 180, color: '#2f6fb8'});
        G.lineas($('#hsNivel'), [{label: 'Nivel promedio', puntos: nivMes, color: '#b8860b'}], et, {fmt: (v) => fmt(v, 1), vacio: 'Aún no hay historial de niveles.'});
        void nivN;
        G.lineas($('#hsRiq'), [{label: 'Dinero total', puntos: riqSerie, color: '#b8860b'}], et, {area: true, fmt: v => fmt(v, 0) + ' po'});
        G.lineas($('#hsMis'), [{label: 'Registradas', puntos: misTot, color: '#8c7d68'}, {label: 'Completadas', puntos: misComp, color: '#3f7f1f'}], et);
        G.lineas($('#hsClases'), clasesSerie, et);
        G.lineas($('#hsMag'), [{label: 'Objetos mágicos', puntos: mag, color: '#6b4fc4'}], et, {area: true});
        if (h.tiradas?.length) G.columnas($('#hsTir'), h.tiradas.map(t => ({label: etMes(t.m), value: t.n, nota: `suma media ${fmt(t.total)}`})), {unidad: 'tiradas', alto: 170});
        const set = () => { st.histDesde = $('#hsDesde').value || null; st.histHasta = $('#hsHasta').value || null; SECCIONES.historia(host); };
        $('#hsDesde').addEventListener('change', set); $('#hsHasta').addEventListener('change', set);
        $('#hsReset').addEventListener('click', () => { st.histDesde = st.histHasta = null; SECCIONES.historia(host); });
    };

    /* ---------------------------------------------------------- Comparador */
    SECCIONES.comparador = host => {
        const C = ctx(), B = st.ds.base, L = lista();
        const sel = st.comparar.map(porId).filter(Boolean);
        const base = sel[0];
        const sugerir = q => {
            const f = M.fold(q);
            return B.personajes.filter(p => !st.comparar.includes(p.id) && (!st.mismoNivel || !base || p.nivel === base.nivel) && M.fold(p.nombre + ' ' + p.corto + ' ' + nomJug(p.jugador)).includes(f)).slice(0, 8);
        };
        const prom = k => M.media(L.map(p => p.ab?.[k]));
        const filas = [
            ['Jugador', p => nomJug(p.jugador)], ['Estado', p => p.estado], ['Raza', p => p.raza || '—'], ['Clase', p => (p.clases?.length > 1 ? p.clases.map(c => c.clase + (c.nivel ? ' ' + c.nivel : '')).join(' / ') : p.clase || '—')],
            ['Subclase', () => 'Sin registrar'], ['Nivel', p => p.nivel, 'num'],
            ...AB.map(a => [a.n, p => p.ab?.[a.k], 'num', a.k]),
            ['Suma de atributos', p => M.perfilAtributos(p)?.suma, 'num'],
            ['Puntos de golpe', p => p.hoja?.pg, 'num'], ['Clase de armadura', p => p.hoja?.ca, 'num'], ['Iniciativa', p => p.hoja?.ini, 'num'], ['Velocidad', p => p.hoja?.vel, 'num'], ['Percepción pasiva', p => p.hoja?.pp, 'num'],
            ...AB.map(a => ['Salvación ' + a.c, p => p.hoja?.sal?.[a.k]?.v, 'num']),
            ...Object.keys(B.habilidades || {}).map(h => [h, p => p.hoja?.hab?.[h]?.v, 'num']),
            ['Idiomas', p => (p.hoja?.textoCompetencias ? p.hoja.idiomas.join(', ') || '—' : null)],
            ['Resistencias', () => 'Sin registrar'],
            ['Dinero en la Banca', p => C.eco?.get(p.id)?.saldo, 'po'],
            ['Objetos en el inventario', p => (C.inv?.visibles.has(p.id) ? C.inv.porPj.get(p.id)?.unidades ?? 0 : 'Privado'), 'num'],
            ['Objetos mágicos', p => (C.inv?.visibles.has(p.id) ? C.inv.porPj.get(p.id)?.magicos ?? 0 : 'Privado'), 'num'],
            ['Misiones', p => C.mis?.porPj.get(p.id)?.n ?? 0, 'num'], ['Misiones con éxito', p => C.mis?.porPj.get(p.id)?.exito ?? 0, 'num'],
            ['Relaciones', p => C.rel?.get(p.id)?.n ?? 0, 'num'],
        ];
        const celdas = filas.map(([n, g, tipo, ab]) => {
            const vals = sel.map(p => g(p));
            const nums = vals.filter(v => typeof v === 'number');
            const mx = nums.length > 1 ? Math.max(...nums) : null, mn = nums.length > 1 ? Math.min(...nums) : null;
            const iguales = vals.every(v => JSON.stringify(v) === JSON.stringify(vals[0]));
            return {n, vals, tipo, ab, mx, mn, iguales, vacia: vals.every(v => v == null)};
        }).filter(c => !c.vacia && (!st.soloDif || !c.iguales));
        host.innerHTML = encabezado('XII', 'Lado a lado', 'Comparador de personajes', 'Elige entre 2 y 6 personajes. El mayor de cada fila brilla en dorado y el menor en rojo; la última columna es el promedio del gremio (con los filtros actuales).') + `
            <div class="est-cmp-busca">
                <label class="est-buscar">${I.svg('lupa')}<input id="cmpQ" type="search" placeholder="Añadir personaje…" autocomplete="off" aria-label="Añadir personaje" ${sel.length >= 6 ? 'disabled' : ''}></label>
                <div class="est-sug" id="cmpSug" role="listbox"></div>
                <label class="est-chk"><input type="checkbox" id="cmpDif"${st.soloDif ? ' checked' : ''}> Solo diferencias</label>
                <label class="est-chk"><input type="checkbox" id="cmpNivel"${st.mismoNivel ? ' checked' : ''}> Sugerir solo del mismo nivel${base?.nivel ? ` (${base.nivel})` : ''}</label>
                ${sel.length ? '<button type="button" class="ink-button subtle" id="cmpLimpiar">Vaciar</button>' : ''}
            </div>
            ${sel.length ? `<div class="est-cmp-retratos">${sel.map((p, i) => `<figure style="--c:${G.colorCat(i)}">${p.retrato || p.mini ? `<img src="${esc(p.retrato || p.mini)}" alt="" loading="lazy">` : `<span>${I.svg('linaje')}</span>`}<figcaption><a href="${esc(urlPj(p.id))}">${esc(p.nombre)}</a><small>${esc(nomJug(p.jugador))}</small></figcaption><button type="button" class="est-quitar" data-quitar="${esc(p.id)}" aria-label="Quitar a ${esc(p.nombre)}">${I.svg('cerrar')}</button></figure>`).join('')}</div>` : '<p class="est-vacio-txt">Todavía no hay nadie en la balanza. Busca un nombre arriba o usa el botón de la balanza en cualquier lista.</p>'}
            ${sel.length >= 1 ? `<div class="est-grid">
                ${tarjeta('Atributos superpuestos', '<div id="cmpRadar"></div>', {icono: 'diana'})}
                ${tarjeta('Frente a la media del gremio', '<div id="cmpBarras"></div>', {icono: '', sub: 'Azul = por encima de la media; rojo = por debajo. El número es su puntuación.'})}
                ${tarjeta('Tabla completa', `<div class="est-tabla-scroll"><table class="est-tabla est-cmp-tabla"><thead><tr><th></th>${sel.map((p, i) => `<th style="--c:${G.colorCat(i)}">${esc(p.corto)}</th>`).join('')}<th class="prom">Gremio</th></tr></thead><tbody>${celdas.map(c => `<tr><th scope="row">${esc(c.n)}</th>${c.vals.map(v => `<td class="${typeof v === 'number' && v === c.mx && c.mx !== c.mn ? 'max' : ''}${typeof v === 'number' && v === c.mn && c.mx !== c.mn ? ' min' : ''}">${v == null ? '—' : c.tipo === 'po' ? esc(po(v)) : typeof v === 'number' ? (c.ab ? `${v} <small>${M.signo(M.mod(v))}</small>` : esc(fmt(v, 1))) : esc(v)}</td>`).join('')}<td class="prom">${c.ab ? fmt(prom(c.ab)) : ''}</td></tr>`).join('')}</tbody></table></div>`, {icono: '', ancha: true})}
            </div>` : ''}`;
        const q = $('#cmpQ'), sug = $('#cmpSug');
        q?.addEventListener('input', () => {
            const r = q.value.trim() ? sugerir(q.value.trim()) : [];
            sug.innerHTML = r.map(p => `<button type="button" role="option" data-sug="${esc(p.id)}">${p.mini ? `<img src="${esc(p.mini)}" alt="" loading="lazy">` : ''}<span>${esc(p.nombre)}</span><small>${esc([nomJug(p.jugador), p.clase, p.nivel ? 'Nv ' + p.nivel : ''].filter(Boolean).join(' · '))}</small></button>`).join('');
        });
        sug?.addEventListener('click', e => { const b = e.target.closest('[data-sug]'); if (b) { st.comparar = [...st.comparar, b.dataset.sug].slice(0, 6); ir('comparador'); setTimeout(() => $('#cmpQ')?.focus(), 30); } });
        $$('[data-quitar]', host).forEach(b => b.addEventListener('click', () => { st.comparar = st.comparar.filter(x => x !== b.dataset.quitar); ir('comparador'); }));
        $('#cmpLimpiar')?.addEventListener('click', () => { st.comparar = []; ir('comparador'); });
        $('#cmpDif')?.addEventListener('change', e => { st.soloDif = e.target.checked; SECCIONES.comparador(host); });
        $('#cmpNivel')?.addEventListener('change', e => { st.mismoNivel = e.target.checked; SECCIONES.comparador(host); });
        if (sel.length) {
            const conAb = sel.filter(M.abCompleto);
            G.radar($('#cmpRadar'), [{label: 'Promedio del gremio', valores: Object.fromEntries(AB.map(a => [a.k, prom(a.k)])), color: '#8c7d68', punteado: true}, ...conAb.map(p => ({label: p.nombre, valores: p.ab, color: G.colorCat(sel.indexOf(p))}))], AB.map(a => ({key: a.k, label: a.c})), {min: 0, max: Math.max(20, ...conAb.flatMap(p => AB.map(a => p.ab[a.k])))});
            G.calor($('#cmpBarras'), sel.map(p => ({label: p.nombre, img: p.mini})), AB.map(a => ({label: a.c})), (i, k) => {
                const v = sel[i].ab?.[AB[k].k], m = prom(AB[k].k);
                return v == null || m == null ? {v: null, vacio: '—'} : {v: v - m, texto: String(v), tip: `${v} · ${M.signo(Math.round((v - m) * 10) / 10)} respecto a la media del gremio (${fmt(m)})`};
            }, {divergente: true});
        }
    };

    /* ---------------------------------------------------------- Salón de la Fama */
    SECCIONES.salon = host => {
        const C = ctx();
        // Los récords de inventario solo se muestran al DM: un jugador solo ve algunos inventarios y el «récord» sería engañoso.
        const recs = M.salon(C).map(r => (r.privado && !st.ds.inv?.admin ? {...r, estado: 'privado', ganadores: []} : r));
        const cats = [...new Set(recs.map(r => r.cat))];
        const destacado = ['magnate', 'veterano', 'titan'].map(id => recs.find(r => r.id === id && r.estado === 'ok')).filter(Boolean);
        const tarjetaR = r => `<article class="est-rec${r.estado !== 'ok' ? ' vacio' : ''}">
            <header><span class="est-medalla">${I.svg(r.ico)}</span><div><h4>${esc(r.t)}</h4><p>${esc(r.d)}</p></div></header>
            ${r.estado === 'ok' ? `<div class="est-rec-gan">${r.ganadores.slice(0, 6).map(p => `<a href="${esc(urlPj(p.id))}" class="est-rec-pj"><span class="est-rec-marco">${p.mini ? `<img src="${esc(p.mini)}" alt="" loading="lazy">` : I.svg('linaje')}</span><strong>${esc(p.nombre)}</strong><small>${esc(nomJug(p.jugador))}</small></a>`).join('')}${r.ganadores.length > 6 ? `<button type="button" class="est-mas-pj" data-cajon='${esc(JSON.stringify(r.ganadores.map(g => g.id)))}' data-cajon-t="${esc(r.t)}">+${r.ganadores.length - 6} empatados</button>` : ''}</div>
                <p class="est-rec-val">${esc(r.texto)}${r.ganadores.length > 1 ? ` · <em>empate de ${r.ganadores.length}</em>` : ''}</p>
                <details class="est-rec-podio"><summary>Ver el podio</summary><ol>${r.podio.map(x => `<li>${chip(x.p)}<b>${esc(x.texto)}</b></li>`).join('')}</ol></details>
                <p class="est-rec-cob">Entre ${r.n} de ${r.total} personajes con el dato${r.muestra ? ` (mínimo ${C.crit.salon?.muestra_minima_misiones || 3} misiones terminadas)` : ''}${r.fuente === 'hoja' ? ' · de las hojas importadas' : ''}</p>`
                : `<p class="est-rec-val">${r.estado === 'privado' ? 'Récord privado: los inventarios solo los ve el DM.' : r.estado === 'sin-cargar' ? (r.req === 'inv' ? 'Privado: entra con tu cuenta.' : 'No se pudo cargar.') : 'Nadie tiene todavía este dato registrado.'}</p>`}
        </article>`;
        host.innerHTML = encabezado('XIII', 'Gloria del Favor de Jack', 'Salón de la Fama', 'Récords que se actualizan solos cuando cambian los expedientes, la Banca o las misiones. Si hay empate, todos comparten el honor. Los récords respetan los filtros de arriba.') + `
            ${destacado.length ? `<div class="est-podio">${destacado.map((r, i) => `<div class="est-podio-p p${[2, 1, 3][i]}"><span class="est-podio-t">${esc(r.t)}</span>${r.ganadores[0]?.mini ? `<img src="${esc(r.ganadores[0].mini)}" alt="" loading="lazy">` : ''}<strong>${esc(r.ganadores.map(g => g.nombre).slice(0, 2).join(' y '))}${r.ganadores.length > 2 ? '…' : ''}</strong><small>${esc(r.texto)}</small><span class="est-podio-base">${['II', 'I', 'III'][i]}</span></div>`).join('')}</div>` : ''}
            ${cats.map(c => `<section class="est-salon-cat"><h3 class="est-salon-titulo"><span>${esc(c)}</span></h3><div class="est-recs">${recs.filter(r => r.cat === c).map(tarjetaR).join('')}</div></section>`).join('')}`;
    };

    /* ---------------------------------------------------------- Curiosidades */
    const vistas = () => { try { return JSON.parse(localStorage.getItem('est-cur-vistas') || '[]'); } catch (_) { return []; } };
    const marcarVista = id => { try { const v = vistas().filter(x => x !== id); v.push(id); localStorage.setItem('est-cur-vistas', JSON.stringify(v.slice(-60))); } catch (_) {} };
    SECCIONES.curiosidades = host => {
        const C = ctx();
        const cur = M.curiosidades(C);
        const pintar = () => {
            const c = M.siguienteCuriosidad(cur, vistas());
            st.curiosidad = c;
            if (c) marcarVista(c.id);
            const caja = $('#crActual');
            caja.classList.remove('gira'); void caja.offsetWidth; caja.classList.add('gira');
            caja.innerHTML = c ? `<p class="est-cur-num">Curiosidad ${cur.indexOf(c) + 1} de ${cur.length}</p><blockquote>${esc(c.texto)}</blockquote>${c.detalle ? `<p class="est-mini-nota">${esc(c.detalle)}</p>` : ''}${c.ids.length ? chips(c.ids, 8) : ''}` : '<p>Hacen falta más datos para descubrir curiosidades.</p>';
        };
        host.innerHTML = encabezado('XIV', 'Lo que nadie había notado', 'Curiosidades del gremio', 'Cada frase se calcula ahora mismo con los datos reales y los filtros elegidos. El botón evita repetir las que ya viste.') + `
            <div class="est-cur"><div class="est-cur-papel" id="crActual" aria-live="polite"></div><button type="button" class="ink-button est-cur-btn" id="crOtra">${I.svg('estrella')} Descubrir otra curiosidad</button></div>
            ${tarjeta(`Todas las curiosidades (${cur.length})`, `<ul class="est-cur-lista">${cur.map(c => `<li>${esc(c.texto)}${c.ids.length ? ` <button type="button" class="est-link" data-cajon='${esc(JSON.stringify(c.ids))}' data-cajon-t="Curiosidad">ver ${c.ids.length}</button>` : ''}</li>`).join('')}</ul>`, {icono: 'estrella', ancha: true})}`;
        $('#crOtra').addEventListener('click', pintar);
        pintar();
    };

    /* ---------------------------------------------------------- criterios */
    function abrirCriterios() {
        const d = $('#criterios'), c = st.ds.base.criterios;
        $('#critCuerpo').innerHTML = `<p>Estas reglas solo <strong>agrupan e interpretan</strong> los datos; nunca cambian un expediente. Origen: ${c.origen === 'editado' ? 'editadas por el DM' : 'las de fábrica'}.</p>
            <h3>Funciones del gremio</h3>${(c.roles || []).map(r => `<details><summary>${I.svg(r.icono)} ${esc(r.nombre)} · umbral ${esc(r.umbral)}</summary><ul>${r.reglas.map(x => `<li>${esc(x.tipo)}: ${esc(x.valores ? x.valores.join(', ') : x.atributo ? x.atributo.toUpperCase() + ' ≥ ' + x.min : x.habilidad ? 'competente en ' + x.habilidad : x.campo ? x.campo + ' ≥ ' + x.min : x.contiene ? x.contiene.join(', ') : 'aptitud ≥ ' + x.min)}: +${esc(x.puntos || 1)}</li>`).join('')}</ul></details>`).join('')}
            <h3>Clases</h3><p>${Object.entries(c.clases || {}).map(([k, v]) => `${esc(k)} (d${esc(v.dado)}, magia ${esc(v.magia)}${v.aptitud ? ' ' + esc(v.aptitud.toUpperCase()) : ''})`).join(' · ')}</p>
            <h3>Alias de escritura</h3><p>${Object.entries(c.alias?.raza || {}).map(([k, v]) => `«${esc(k)}» se lee como ${esc(v)}`).join(' · ')}</p>
            <h3>Valores que cuentan como desconocidos</h3><p>${(c.desconocidos || []).map(x => `«${esc(x)}»`).join(' ')}</p>
            ${E.admin ? `<h3>Editar (solo DM)</h3><p class="est-mini-nota">JSON completo. Se guarda en admin/data/estadisticas/criterios.json; «Restablecer» vuelve a los de fábrica.</p><textarea id="critTxt" rows="14" spellcheck="false"></textarea><p class="est-acciones"><button type="button" class="ink-button" id="critGuardar">Guardar criterios</button><button type="button" class="ink-button subtle" id="critReset">Restablecer</button><span id="critMsg" role="status"></span></p>` : ''}`;
        if (E.admin) {
            const {origen, ...resto} = c; void origen;
            $('#critTxt').value = JSON.stringify(resto, null, 2);
            const enviar = async body => {
                const r = await fetch(E.api, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({...body, csrf: E.csrf, accion: 'criterios'})}).then(x => x.json()).catch(() => ({ok: false, error: 'Sin conexión'}));
                $('#critMsg').textContent = r.ok ? 'Guardado. Recargando…' : r.error;
                if (r.ok) setTimeout(() => location.reload(), 700);
            };
            $('#critGuardar').addEventListener('click', () => { try { enviar({criterios: JSON.parse($('#critTxt').value)}); } catch (e) { $('#critMsg').textContent = 'El JSON no es válido: ' + e.message; } });
            $('#critReset').addEventListener('click', () => enviar({restablecer: true}));
        }
        d.showModal();
    }

    /* ---------------------------------------------------------- arranque */
    (async function inicio() {
        const base = await cargar('base');
        $('#cargando').hidden = true;
        if (!base) { $('#contenido').insertAdjacentHTML('beforeend', '<div class="est-error">No se pudieron abrir los registros del gremio. Recarga la página en un momento.</div>'); $('#fCuenta').textContent = ''; return; }
        aplicarModo((() => { try { return localStorage.getItem('est-modo'); } catch (_) { return null; } })());
        $('#fModo')?.addEventListener('click', () => aplicarModo(st.modo === 'archivero' ? 'aventurero' : 'archivero'));
        montarFiltros();
        pintarCuenta();
        leerHash();
        // Precarga en segundo plano lo que casi todas las secciones usan.
        setTimeout(() => ['misiones', 'economia', 'relaciones'].forEach(cargar), 600);
    })();
})();
