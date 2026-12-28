/* Favor de Jack · Consulta rápida, en todas las páginas del sitio.

   · Ctrl + K (⌘ + K en Mac) abre un buscador del compendio de la Wikidot: nombres (también en
     inglés), tipo de cada ficha, encabezados de los textos y, si hace falta, los textos
     completos; tolera errores de una o dos letras y muestra la ficha elegida al lado.
   · Fichas emergentes: al pasar el ratón (o tocar, en el móvil) por un conjuro, objeto
     mágico, estado o monstruo se ve su ficha sin salir de la página. En otras páginas se
     reconocen los nombres que ocupan un texto completo (una celda, un elemento de una
     lista…); dentro de la Wikidot, los enlaces entre fichas.
   · Se puede apagar desde el buscador (se recuerda en este navegador).

   Los datos son los JSON de wikidot/data/ (pasan por wikidot/api.php, porque Nginx no sirve
   .json) y el navegador los guarda: la dirección lleva ?v=<fecha del archivo>. La
   configuración llega en el atributo data-consulta de esta etiqueta <script>
   (la escribe favor_head() en includes/site.php). */
(() => {
    'use strict';

    const yo = document.currentScript;
    let cfg = null;
    try { cfg = JSON.parse((yo && yo.dataset.consulta) || 'null'); } catch { cfg = null; }
    if (!cfg || typeof cfg.base !== 'string' || !cfg.v || !cfg.v.indice) return;

    const CLAVE_LS = 'fdj-consulta';
    const enWikidot = !!document.getElementById('wd-boot');
    const conRaton = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const NOMBRES = { conjuros: 'Conjuro', objetos: 'Objeto mágico', monstruos: 'Monstruo', reglas: 'Regla', clases: 'Clase', razas: 'Raza', trasfondos: 'Trasfondo', dotes: 'Dote' };

    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const norm = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const leerAjuste = () => { try { return localStorage.getItem(CLAVE_LS) !== 'off'; } catch { return true; } };
    const guardarAjuste = (si) => { try { localStorage.setItem(CLAVE_LS, si ? 'on' : 'off'); } catch { /* modo privado */ } };
    let activa = leerAjuste();

    // Dirección de una ficha de la Wikidot (dentro de la Wikidot basta con cambiar el #).
    const rutaFicha = (cat, id, marca) => `${enWikidot ? '' : `${cfg.base}wikidot/`}#/${cat}/${id}${marca ? `/${marca}` : ''}`;
    const urlDatos = (c) => `${cfg.base}wikidot/api.php?datos=${encodeURIComponent(c)}&v=${encodeURIComponent(String(cfg.v[c] || 0))}`;

    /* -------------------------------------------------------------- datos */
    const cache = {};
    function cargar(c) {
        if (!cache[c]) {
            cache[c] = fetch(urlDatos(c), { credentials: 'same-origin' })
                .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
                .catch((e) => { delete cache[c]; throw e; });
        }
        return cache[c];
    }
    let indice = null;
    function cargarIndice() {
        if (!indice) {
            indice = cargar('indice').then((d) => {
                const porClave = new Map();
                const porNombre = new Map();
                d.e.forEach((f) => {
                    const [cat, id, n, en, , marcar, alias] = f;
                    porClave.set(`${cat}:${id}`, f);
                    if (!marcar) return;
                    [n, en, ...(alias || [])].forEach((x) => {
                        const k = norm(x);
                        if (k.length >= 3 && !porNombre.has(k)) porNombre.set(k, f);
                    });
                });
                return { e: d.e, h: d.h || [], porClave, porNombre };
            }).catch((e) => { indice = null; throw e; });
        }
        return indice;
    }
    async function entradaCompleta(cat, id) {
        const d = await cargar(cat);
        const lista = Array.isArray(d) ? d : (d.srd || []);
        return lista.find((x) => x.id === id) || null;
    }

    /* -------------------------------------------------------------- HTML seguro
       Lista blanca, como seguro() de wikidot.js: los datos vienen limpios del constructor. */
    const TAGS = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'H2', 'H3', 'H4', 'H5', 'SPAN', 'A', 'BLOCKQUOTE']);
    function seguro(html) {
        const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
        const raiz = doc.body.firstChild;
        (function limpiar(nodo) {
            [...nodo.childNodes].forEach((h) => {
                if (h.nodeType === 3) return;
                if (h.nodeType !== 1 || !TAGS.has(h.tagName)) { h.replaceWith(doc.createTextNode(h.textContent || '')); return; }
                const destino = h.tagName === 'A' ? h.getAttribute('data-wd') || '' : '';
                const tirada = h.tagName === 'SPAN' && h.getAttribute('class') === 'wd-dado' ? h.getAttribute('data-tirada') || '' : '';
                [...h.attributes].forEach((a) => h.removeAttribute(a.name));
                if (tirada) { h.className = 'fdj-dado'; h.setAttribute('data-tirada', tirada); }
                if (h.tagName === 'A') {
                    const m = /^([a-z]+):([a-z0-9-]+)(?:#([a-z0-9-]+))?$/.exec(destino);
                    if (m) h.setAttribute('href', rutaFicha(m[1], m[2], m[3]));
                    else h.replaceWith(doc.createTextNode(h.textContent || ''));
                }
                if (/^H[2-5]$/.test(h.tagName)) {
                    const p = doc.createElement('p'); const s = doc.createElement('strong');
                    s.textContent = h.textContent || ''; p.appendChild(s); h.replaceWith(p); return;
                }
                limpiar(h);
            });
        })(raiz);
        return raiz.innerHTML;
    }

    // Los capítulos largos de reglas no caben en una ficha: se muestra el comienzo.
    function recortar(html, max = 2200) {
        const caja = document.createElement('div');
        caja.innerHTML = html;
        let total = 0;
        let cortado = false;
        [...caja.children].forEach((h) => {
            if (cortado) { h.remove(); return; }
            total += (h.textContent || '').length;
            if (total > max && h !== caja.firstElementChild) { h.remove(); cortado = true; }
        });
        if (cortado) caja.insertAdjacentHTML('beforeend', '<p class="fdj-t-mas">… sigue en la Wikidot.</p>');
        return caja.innerHTML;
    }

    /* -------------------------------------------------------------- dados de la ficha */
    function tirar(expr) {
        const partes = String(expr).replace(/-/g, '+-').split('+').filter(Boolean);
        let total = 0; const detalle = [];
        for (const p of partes) {
            const m = /^(-?)(\d*)d(\d+)$/i.exec(p);
            if (m) {
                const n = Math.min(parseInt(m[2] || '1', 10), 100); const caras = parseInt(m[3], 10);
                const t = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * caras));
                total += t.reduce((a, b) => a + b, 0) * (m[1] ? -1 : 1); detalle.push(`[${t.join(', ')}]`);
            } else if (/^-?\d+$/.test(p)) { total += parseInt(p, 10); detalle.push(p); } else return null;
        }
        return { total, detalle: detalle.join(' + ') };
    }

    /* -------------------------------------------------------------- ficha emergente */
    let tarjeta = null;
    let origen = null;     // elemento que abrió la ficha
    let tMostrar = 0;
    let tOcultar = 0;
    let pedido = 0;        // para ignorar respuestas viejas

    function crearTarjeta() {
        if (tarjeta) return tarjeta;
        tarjeta = document.createElement('div');
        tarjeta.className = 'fdj-tarjeta';
        tarjeta.setAttribute('role', 'dialog');
        tarjeta.setAttribute('aria-live', 'polite');
        tarjeta.hidden = true;
        document.body.appendChild(tarjeta);
        tarjeta.addEventListener('mouseenter', () => clearTimeout(tOcultar));
        tarjeta.addEventListener('mouseleave', () => ocultarLuego());
        tarjeta.addEventListener('click', (e) => {
            const d = e.target.closest('.fdj-dado');
            if (d) {
                const r = tirar(d.dataset.tirada || '');
                const pie = tarjeta.querySelector('.fdj-tirada');
                if (r && pie) pie.innerHTML = `🎲 <strong>${esc(d.dataset.tirada)}</strong> → ${esc(r.detalle)} = <b>${r.total}</b>`;
                return;
            }
            if (e.target.closest('.fdj-cerrar')) ocultar();
        });
        return tarjeta;
    }

    function colocar(el) {
        const r = el.getBoundingClientRect();
        const t = tarjeta;
        t.style.left = '0px'; t.style.top = '0px';
        const ancho = t.offsetWidth; const alto = t.offsetHeight;
        const vw = document.documentElement.clientWidth; const vh = window.innerHeight;
        let x = Math.min(Math.max(8, r.left), vw - ancho - 8);
        let y = r.bottom + 8;
        if (y + alto > vh - 8 && r.top - alto - 8 > 8) y = r.top - alto - 8;
        if (y + alto > vh - 8) y = Math.max(8, vh - alto - 8);
        x = Math.max(8, x);
        t.style.left = `${Math.round(x)}px`; t.style.top = `${Math.round(y)}px`;
    }

    // «conjuros:bola-de-fuego», un enlace data-wd o un enlace a la Wikidot → [cat, id, ancla]
    function destinoDe(el) {
        if (el.dataset.consulta) return el.dataset.consulta.split(':').concat(['']).slice(0, 3);
        const wd = el.getAttribute('data-wd');
        let m = wd && /^([a-z]+):([a-z0-9-]+)(?:#([a-z0-9-]+))?$/.exec(wd);
        if (m) return [m[1], m[2], m[3] || ''];
        const href = el.getAttribute('href') || '';
        m = /wikidot\/(?:index\.php)?#\/([a-z]+)\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/.exec(href);
        return m ? [m[1], m[2], m[3] || ''] : null;
    }

    function cabecera(f, cat, id, marca, titulo) {
        const [, , n, en, resumen] = f || [cat, id, titulo || id, '', ''];
        return `<header class="fdj-t-cab"><a href="${esc(rutaFicha(cat, id, marca))}" class="fdj-t-nombre">${esc(titulo || n)}</a>
            <span class="fdj-t-tag">${esc(NOMBRES[cat] || cat)}</span>
            ${en && en !== n && !titulo ? `<small class="fdj-t-en">${esc(en)}</small>` : ''}
            ${titulo ? `<small class="fdj-t-en">en ${esc(n)}</small>` : (resumen && norm(resumen) !== norm(NOMBRES[cat]) ? `<p class="fdj-t-resumen">${esc(resumen)}</p>` : '')}
            <button type="button" class="fdj-cerrar" aria-label="Cerrar">×</button></header>`;
    }

    const signo = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
    function cuerpoMonstruo(m) {
        const campo = (k) => (m.campos.find(([c]) => c === k) || [])[1] || '';
        const cars = ['FUE', 'DES', 'CON', 'INT', 'SAB', 'CAR'];
        return `<p class="fdj-t-linea">${esc(m.linea)}</p>
            <p><strong>CA</strong> ${esc(campo('Clase de Armadura') || m.ca)} · <strong>PG</strong> ${esc(campo('Puntos de golpe') || m.pg)}</p>
            <p><strong>Velocidad</strong> ${esc(campo('Velocidad'))}</p>
            <div class="fdj-t-car">${cars.map((c, k) => `<span><b>${c}</b>${m.car[k]} (${signo(Math.floor((m.car[k] - 10) / 2))})</span>`).join('')}</div>
            <p><strong>Desafío</strong> ${esc(m.vd)} (${Number(m.px).toLocaleString('es')} PX)</p>
            ${m.rasgos.length ? `<p><strong>Rasgos:</strong> ${m.rasgos.map((i) => esc(i.n)).join(', ')}</p>` : ''}
            <p><strong>Acciones:</strong> ${m.acciones.map((i) => esc(i.n)).join(', ') || '—'}</p>
            ${m.legendarias.length ? `<p><strong>Legendarias:</strong> ${m.legendarias.map((i) => esc(i.n)).join(', ')}</p>` : ''}`;
    }
    function cuerpoConjuro(s) {
        // Mismo formato que la ficha de la Wikidot (vistaConjuro en wikidot.js).
        const linea = `${s.nivel === 0 ? `Truco de ${String(s.escuela).toLowerCase()}` : `${s.escuela} de nivel ${s.nivel}`}${s.ritual ? ' (ritual)' : ''}`;
        const duracion = s.conc ? `Concentración, ${String(s.duracion).replace(/^Hasta/, 'hasta')}` : s.duracion;
        return `<p class="fdj-t-linea">${esc(linea)}</p>
            <dl class="fdj-t-datos"><div><dt>Tiempo</dt><dd>${esc(s.tiempo)}</dd></div><div><dt>Alcance</dt><dd>${esc(s.alcance)}</dd></div>
            <div><dt>Componentes</dt><dd>${esc(s.comp)}</dd></div><div><dt>Duración</dt><dd>${esc(duracion)}</dd></div></dl>
            <div class="fdj-t-texto">${seguro(s.html)}</div>`;
    }

    async function rellenar(cat, id, marca) {
        const mio = ++pedido;
        const t = crearTarjeta();
        let f = null;
        try { f = (await cargarIndice()).porClave.get(`${cat}:${id}`) || null; } catch { f = null; }
        if (mio !== pedido) return;
        t.innerHTML = `${cabecera(f, cat, id, marca)}<div class="fdj-t-cuerpo"><p class="fdj-t-cargando">Abriendo el compendio…</p></div>`;
        if (origen) colocar(origen);
        let x = null;
        try { x = await entradaCompleta(cat, id); } catch { x = null; }
        if (mio !== pedido || t.hidden) return;
        const cuerpo = t.querySelector('.fdj-t-cuerpo');
        if (!x) { cuerpo.innerHTML = '<p class="fdj-t-cargando">No pude abrir esta ficha. Ábrela en la Wikidot.</p>'; return; }
        let html = '';
        let titulo = '';
        if (marca && cat === 'monstruos') {
            const it = [...x.rasgos, ...x.acciones, ...x.reacciones, ...x.legendarias].find((i) => i.a === marca);
            if (it) { titulo = it.n; html = `<div class="fdj-t-texto">${seguro(it.html)}</div>`; }
        } else if (marca && cat === 'clases') {
            const r = (x.rasgos || []).find((i) => i.id === marca);
            if (r) { titulo = r.n; html = `<div class="fdj-t-texto">${seguro(r.html)}</div>`; }
        }
        if (!html) {
            if (cat === 'monstruos') html = cuerpoMonstruo(x);
            else if (cat === 'conjuros') html = cuerpoConjuro(x);
            else html = `<div class="fdj-t-texto">${recortar(seguro(x.html || ''))}</div>`;
        }
        if (titulo) t.querySelector('.fdj-t-cab').outerHTML = cabecera(f || [cat, id, x.n, x.en, ''], cat, id, marca, titulo);
        else if (cat === 'conjuros' || cat === 'monstruos') t.querySelector('.fdj-t-resumen')?.remove(); // el cuerpo ya lo dice
        cuerpo.innerHTML = `${html}<p class="fdj-tirada" aria-live="polite"></p>
            <a class="fdj-t-abrir" href="${esc(rutaFicha(cat, id, marca))}">Abrir en la Wikidot →</a>`;
        if (origen) colocar(origen);
    }

    function mostrar(el) {
        const d = destinoDe(el);
        if (!d || !NOMBRES[d[0]]) return;
        crearTarjeta();
        clearTimeout(tOcultar);
        if (origen === el && !tarjeta.hidden) return;
        origen = el;
        tarjeta.hidden = false;
        tarjeta.innerHTML = '<p class="fdj-t-cargando">Abriendo el compendio…</p>';
        colocar(el);
        rellenar(d[0], d[1], d[2]);
    }
    function ocultar() {
        clearTimeout(tMostrar); clearTimeout(tOcultar);
        pedido++;
        if (tarjeta) tarjeta.hidden = true;
        origen = null;
    }
    function ocultarLuego() { clearTimeout(tOcultar); tOcultar = setTimeout(ocultar, 260); }

    const DISPARADORES = '[data-consulta], a[data-wd], a[href*="wikidot/#/"]';
    if (conRaton) {
        document.addEventListener('mouseover', (e) => {
            if (!activa) return;
            const el = e.target.closest && e.target.closest(DISPARADORES);
            if (!el || (tarjeta && tarjeta.contains(el))) return;
            clearTimeout(tOcultar);
            if (el === origen) return;
            clearTimeout(tMostrar);
            tMostrar = setTimeout(() => mostrar(el), 280);
        });
        document.addEventListener('mouseout', (e) => {
            const el = e.target.closest && e.target.closest(DISPARADORES);
            if (!el) return;
            if (e.relatedTarget && el.contains(e.relatedTarget)) return;
            clearTimeout(tMostrar);
            if (el === origen) ocultarLuego();
        });
    } else {
        // Pantalla táctil: tocar un nombre reconocido abre su ficha (los enlaces siguen siendo enlaces).
        document.addEventListener('click', (e) => {
            if (!activa) return;
            const el = e.target.closest && e.target.closest('[data-consulta]');
            if (el) { e.preventDefault(); if (origen === el && tarjeta && !tarjeta.hidden) ocultar(); else mostrar(el); return; }
            if (tarjeta && !tarjeta.hidden && !tarjeta.contains(e.target)) ocultar();
        });
    }
    document.addEventListener('focusin', (e) => {
        if (!activa) return;
        const el = e.target.closest && e.target.closest('a[data-wd], a[href*="wikidot/#/"]');
        if (el) mostrar(el);
    });
    document.addEventListener('focusout', (e) => {
        if (origen && e.target === origen && !(tarjeta && tarjeta.contains(e.relatedTarget))) ocultarLuego();
    });
    window.addEventListener('scroll', () => { if (tarjeta && !tarjeta.hidden) ocultar(); }, { passive: true });
    window.addEventListener('hashchange', ocultar);

    /* -------------------------------------------------------------- reconocer nombres en la página
       Solo elementos cuyo texto COMPLETO es un nombre del índice («Bola de fuego» en una celda,
       «Envenenado» en una lista de estados). No toca enlaces, botones, formularios ni el menú. */
    const CANDIDATOS = 'td, th, li, dd, dt, span, strong, em, b, i, small, p, h3, h4, h5, h6, div';
    const EXCLUIR = 'a, button, input, textarea, select, option, label, summary, script, style, nav, [contenteditable], [role="button"], [role="tab"], [role="link"], [role="menuitem"], [role="option"], [onclick], [data-consulta-no], .favor-bar, .favor-tabbar, .favor-sheet, .fdj-tarjeta, .fdj-paleta, #wd';
    function claveTexto(t) {
        return norm(String(t).replace(/^\s*\d+\s*[x×]\s+/i, '').replace(/\s*(?:[x×]\s*\d+|\(\d+\))\s*$/i, '').replace(/[:.]\s*$/, ''));
    }
    // Grupo de un elemento: su lista, tabla o, si no, su contenedor directo.
    const grupoDe = (el) => el.closest('ul, ol, table, dl') || el.parentElement;
    function marcar(raiz, idx) {
        if (!activa || enWikidot || !raiz || raiz.nodeType !== 1) return;
        const lista = raiz.matches && raiz.matches(CANDIDATOS) ? [raiz, ...raiz.querySelectorAll(CANDIDATOS)] : raiz.querySelectorAll(CANDIDATOS);
        const hallados = [];
        for (const el of lista) {
            if (el.childElementCount) continue;
            const texto = el.textContent || '';
            if (el.dataset.consulta) {
                if (el.dataset.consultaTexto === texto) continue;
                delete el.dataset.consulta; delete el.dataset.consultaTexto; el.classList.remove('fdj-consulta');
            }
            if (texto.length < 3 || texto.length > 60) continue;
            const clave = claveTexto(texto);
            const f = idx.porNombre.get(clave);
            if (!f || el.closest(EXCLUIR)) continue;
            const r = el.getBoundingClientRect();
            if (r.width <= 2 || r.height <= 2) continue; // oculto o solo para lectores de pantalla
            hallados.push({ el, f, texto, suelto: !clave.includes(' ') && (f[0] === 'conjuros' || f[0] === 'monstruos') });
        }
        // Un conjuro o monstruo de una sola palabra («Volar», «Sombra», «Manto») puede ser un
        // nombre de personaje o un objeto: solo se marca si en su lista o tabla hay otro de la
        // misma clase (una lista de conjuros de la hoja, por ejemplo).
        const otrosEn = (h) => {
            const g = grupoDe(h.el);
            return !!g && (hallados.some((o) => o !== h && o.f[0] === h.f[0] && g.contains(o.el))
                || !!g.querySelector(`[data-consulta^="${h.f[0]}:"]`));
        };
        hallados.filter((h) => !h.suelto || otrosEn(h)).forEach(({ el, f, texto }) => {
            el.dataset.consulta = `${f[0]}:${f[1]}`;
            el.dataset.consultaTexto = texto;
            el.classList.add('fdj-consulta');
            if (!conRaton) el.setAttribute('role', 'button');
        });
    }
    function desmarcar() {
        document.querySelectorAll('.fdj-consulta').forEach((el) => {
            el.classList.remove('fdj-consulta'); delete el.dataset.consulta; delete el.dataset.consultaTexto; el.removeAttribute('role');
        });
    }
    const pendientes = new Set();
    let tMarcar = 0;
    function programar(nodo) {
        if (nodo) pendientes.add(nodo.nodeType === 1 ? nodo : nodo.parentElement);
        clearTimeout(tMarcar);
        tMarcar = setTimeout(() => {
            const nodos = [...pendientes].filter(Boolean);
            pendientes.clear();
            cargarIndice().then((idx) => nodos.forEach((n) => { if (n.isConnected) marcar(n, idx); })).catch(() => {});
        }, 450);
    }
    function iniciarMarcas() {
        if (enWikidot || !activa) return;
        const empezar = () => {
            programar(document.body);
            new MutationObserver((cambios) => {
                if (!activa) return;
                for (const c of cambios) {
                    if (c.type === 'characterData') programar(c.target);
                    else c.addedNodes.forEach((n) => { if (n.nodeType === 1 && !n.closest('.fdj-tarjeta, .fdj-paleta')) programar(n); else if (n.nodeType === 3) programar(n); });
                }
            }).observe(document.body, { childList: true, subtree: true, characterData: true });
        };
        if ('requestIdleCallback' in window) requestIdleCallback(empezar, { timeout: 2500 }); else setTimeout(empezar, 800);
    }

    /* -------------------------------------------------------------- buscador (Ctrl + K)
       Busca en los nombres (español, inglés y otros nombres), en la línea de tipo de cada ficha
       (escuela y nivel, rareza, tipo y VD…) y en los títulos de los textos. Sin tildes, con las
       palabras en cualquier orden, sin «de», «la»… y aunque falte o sobre una letra. Si hay pocos
       resultados, o se pide, busca también dentro de todos los textos. Filtros por categoría,
       «conjuro: fuego» para buscar en una sola, últimos abiertos y, en pantallas anchas, la ficha
       del resultado elegido a la derecha. */
    let paleta = null;
    let volverA = null;     // elemento que tenía el foco antes de abrir el buscador
    let opciones = [];      // filas que se pueden elegir, en el orden de la lista
    let elegido = 0;
    let filtro = '';        // '' = todo, una categoría o 'textos'
    let filtroPorPrefijo = false; // el filtro lo puso un prefijo («regla:»…): se quita al borrar el prefijo
    let ultima = null;      // última búsqueda: { c, filas, textos }
    let tFicha = 0;
    let pedidoFicha = 0;
    const MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
    const PLURAL = { conjuros: 'Conjuros', monstruos: 'Monstruos', objetos: 'Objetos', reglas: 'Reglas', clases: 'Clases', razas: 'Razas', trasfondos: 'Trasfondos', dotes: 'Dotes' };
    const CATS_TEXTO = Object.keys(PLURAL);
    // Entre dos nombres iguales va antes la clase que el monstruo («Mago»), etc.
    const DESEMPATE = { clases: 0, razas: 0.001, trasfondos: 0.002, dotes: 0.003, conjuros: 0.004, reglas: 0.005, objetos: 0.006, monstruos: 0.007 };
    // Palabras que no cuentan («bola de fuego» = «bola fuego»).
    const VACIAS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'lo', 'le', 'y', 'e', 'o', 'u', 'a', 'al', 'en', 'un', 'una', 'unos', 'unas', 'con', 'por', 'para', 'su', 'sus', 'the', 'of', 'and', 'an', 'to', 'in']);
    // «conjuro: fuego», «monstruo: dragón»… buscan en una sola categoría.
    const PREFIJOS = { conjuro: 'conjuros', hechizo: 'conjuros', monstruo: 'monstruos', criatura: 'monstruos', bestiario: 'monstruos', objeto: 'objetos', regla: 'reglas', clase: 'clases', raza: 'razas', trasfondo: 'trasfondos', dote: 'dotes', texto: 'textos' };
    // Reglas opcionales (igual que en wikidot.js): las dotes, la multiclase y las «Variante: …».
    const REGLAS_OPCIONALES = new Set(['dotes', 'multiclase', 'opciones-de-personalizacion']);
    const esOpcional = (r) => r.cat === 'dotes' || (r.cat === 'reglas' && REGLAS_OPCIONALES.has(r.id)) || /^variante\b/i.test(r.t || '');
    const CLAVE_RECIENTES = 'fdj-consulta-recientes';
    const EJEMPLOS = ['bola fuego', 'dragon rojo', 'evocación 3', 'poción rara', 'muerto viviente vd 2', 'regla: agarre'];

    const palabras = (t) => norm(t).match(/[a-z0-9]+(?:\/[0-9]+)?/g) || [];
    const sinVacias = (t) => palabras(t).filter((w) => !VACIAS.has(w)).join(' ');
    const ancla = (t) => norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    // Texto sin tildes del mismo largo que el original (para resaltar y recortar).
    const plano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

    // Distancia entre dos palabras (letras cambiadas, de más, de menos o dos vecinas al revés).
    function distancia(a, b, tope) {
        if (a === b) return 0;
        if (Math.abs(a.length - b.length) > tope) return tope + 1;
        let antes = null;
        let fila = Array.from({ length: b.length + 1 }, (_, j) => j);
        for (let i = 1; i <= a.length; i++) {
            const nueva = [i];
            let menor = i;
            for (let j = 1; j <= b.length; j++) {
                let v = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, antes[j - 2] + 1);
                nueva.push(v);
                if (v < menor) menor = v;
            }
            if (menor > tope) return tope + 1;
            antes = fila; fila = nueva;
        }
        return fila[b.length];
    }
    // Raíz aproximada de una palabra: «agarre», «agarrado» y «agarrar» → «agarr»; «herida» y
    // «herido» → «herid». Sirve para plurales, femeninos y formas del verbo.
    const FINALES = ['iendo', 'ando', 'ado', 'ada', 'ido', 'ida', 'ar', 'er', 'ir', 'a', 'o', 'e'];
    function raiz(w) {
        if (w.length < 5 || /[0-9]/.test(w)) return w;
        const r = w.endsWith('iones') ? `${w.slice(0, -5)}ion` : w.replace(/([^aeiou])es$/, '$1').replace(/s$/, '');
        for (const f of FINALES) if (r.endsWith(f) && r.length - f.length >= 4) return r.slice(0, -f.length);
        return r;
    }
    const campo = (t) => { const w = Array.isArray(t) ? t : palabras(t); return { w, r: w.map(raiz) }; };
    // Mejor encaje de una palabra buscada en un campo: 0 igual, 1 comienzo, 1.6–1.8 misma raíz,
    // 2.5 dentro de la palabra, 3–4 con una o dos letras de diferencia (3.5–4.5 si aún se escribe).
    function encaje(q, rq, c, difusa) {
        let mejor = -1;
        if (/^[0-9]/.test(q)) return c.w.includes(q) ? 0 : -1; // los números, enteros: «VD 1» no es «VD 10»
        for (let k = 0; k < c.w.length; k++) {
            const w = c.w[k];
            if (w === q) return 0;
            if (w.startsWith(q)) mejor = 1;
            else if (mejor < 0 || mejor > 1.6) {
                if (c.r[k] === rq) mejor = 1.6;
                else if (rq.length >= 4 && c.r[k].startsWith(rq)) mejor = Math.min(mejor < 0 ? 9 : mejor, 1.8);
                else if (mejor < 0 && q.length >= 4 && w.includes(q)) mejor = 2.5;
            }
        }
        if (mejor >= 0 || !difusa) return mejor;
        const tope = q.length >= 7 ? 2 : 1;
        for (const w of c.w) {
            if (w.length < q.length - tope) continue;
            const dw = distancia(q, w, tope);
            const dp = w.length > q.length ? Math.min(distancia(q, w.slice(0, q.length), tope), distancia(q, w.slice(0, q.length + 1), tope)) : tope + 1;
            const v = dw <= tope ? 2 + dw : dp <= tope ? 2.5 + dp : -1;
            if (v >= 0 && (mejor < 0 || v < mejor)) mejor = v;
        }
        return mejor;
    }

    // Filas del índice ya preparadas para buscar (una vez por página).
    function filasDe(idx) {
        if (idx.filas) return idx.filas;
        const vocab = new Set();
        const fila = (o, campos) => { campos.forEach((c) => c.w.forEach((w) => vocab.add(w))); return Object.assign(o, { campos }); };
        idx.filas = [
            ...idx.e.map(([cat, id, n, en, d, , alias]) => fila({ tipo: 'e', cat, id, marca: '', t: n, en: en || '', d: d || '',
                juntas: [n, en, ...(alias || [])].filter(Boolean).map(sinVacias), largo: n.length },
            [campo(n), campo(en), campo((alias || []).flatMap(palabras)), campo(d)])),
            ...idx.h.map(([cat, id, marca, t, d]) => fila({ tipo: 'h', cat, id, marca, t, en: '', d: d || '', juntas: [sinVacias(t)], largo: t.length },
                [campo(t), campo([]), campo([]), campo(d)])),
        ];
        idx.vocab = [...vocab];
        return idx.filas;
    }
    function leerConsulta(texto) {
        let t = String(texto || '');
        let cat = '';
        const m = /^\s*([^\s:]+)\s*:\s*/.exec(t);
        const w = m ? norm(m[1]) : '';
        const pref = m && (PREFIJOS[w] || PREFIJOS[w.replace(/s$/, '')]);
        if (pref) { cat = pref; t = t.slice(m[0].length); }
        const todas = palabras(t);
        const utiles = todas.filter((w) => !VACIAS.has(w));
        const toks = utiles.length ? utiles : todas;
        return { cat, texto: t.trim(), frase: norm(t), toks, raices: toks.map(raiz), junta: toks.join(' ') };
    }
    function puntuar(f, c, difusas) {
        const [nom, en, alias, extra] = f.campos;
        let total = 0;
        let enNombre = 0;
        for (let k = 0; k < c.toks.length; k++) {
            const q = c.toks[k];
            const rq = c.raices[k];
            // El nombre en español manda; el inglés y los otros nombres, apenas detrás.
            const a = encaje(q, rq, nom, difusas[k]);
            const b = encaje(q, rq, en, difusas[k]);
            const o = encaje(q, rq, alias, difusas[k]);
            const v = [a, b >= 0 ? b + 0.2 : -1, o >= 0 ? o + 0.1 : -1].filter((x) => x >= 0);
            if (v.length) { total += Math.min(...v); enNombre++; continue; }
            const d = encaje(q, rq, extra, difusas[k]);
            if (d < 0) return null;
            total += 3 + d; // solo en la línea de tipo («evocación», «VD 5», «poción»…)
        }
        if (!enNombre) {
            if (f.tipo === 'h') return null; // un título tiene que encajar por sí mismo, no solo por su ficha
            total += 6;
        }
        if (f.juntas.includes(c.junta)) total -= 10;
        else if (f.juntas.some((x) => x.startsWith(c.junta))) total -= 5;
        else if (c.toks.length > 1 && f.juntas.some((x) => x.includes(c.junta))) total -= 3;
        if (f.tipo === 'h') total += 1.5;
        return total + f.largo / 120 + (DESEMPATE[f.cat] || 0);
    }
    // Busca en el índice: fichas y títulos, ordenados (menor puntaje = mejor).
    function buscarEnIndice(idx, c) {
        const filas = filasDe(idx);
        if (!c.toks.length) return [];
        // Una palabra que existe tal cual (o como comienzo) no se busca con errores: «rata» no trae «rana».
        const difusas = c.toks.map((q) => q.length >= 4 && !/^[0-9]/.test(q) && !idx.vocab.some((w) => w.startsWith(q)));
        const res = [];
        for (const f of filas) {
            const p = puntuar(f, c, difusas);
            if (p !== null) res.push({ ...f, p });
        }
        return res.sort((a, b) => a.p - b.p || a.t.localeCompare(b.t, 'es'));
    }

    /* Textos completos: cada ficha partida por sus títulos, con el id que wikidot.js da a cada
       uno (anclarTitulos: «h-» + texto sin tildes, -2, -3… si se repite en la página). */
    let textos = null;
    const decodificador = document.createElement('textarea');
    function textoDe(html) {
        decodificador.innerHTML = String(html || '').replace(/<(?:br|\/p|\/li|\/h[2-6]|\/tr|\/td|\/th)\b[^>]*>/gi, ' $&').replace(/<[^>]*>/g, '');
        return decodificador.value.replace(/\s+/g, ' ').trim().normalize('NFC');
    }
    function partesDe(cat, x) {
        const partes = [];
        const usadas = new Set();
        const trozos = (html, marca0, titulo0, grupo) => {
            const re = /<(h[2-5])\b[^>]*>([\s\S]*?)<\/\1>/gi;
            let desde = 0; let marca = marca0; let titulo = titulo0; let nivel = 1; let m;
            while ((m = re.exec(html || ''))) {
                partes.push({ marca, titulo, nivel, grupo, html: html.slice(desde, m.index) });
                const t = textoDe(m[2]);
                const base = `h-${ancla(t)}`; let a = base;
                for (let k = 2; usadas.has(a); k++) a = `${base}-${k}`;
                usadas.add(a);
                marca = a; titulo = t || titulo0; nivel = Number(m[1][1]); desde = m.index;
            }
            partes.push({ marca, titulo, nivel, grupo, html: (html || '').slice(desde) });
        };
        if (cat === 'monstruos') {
            ['rasgos', 'acciones', 'reacciones', 'legendarias'].forEach((k) => (x[k] || []).forEach((i) => partes.push({ marca: i.a, titulo: i.n, nivel: 1, grupo: i.a, html: `<p><strong>${esc(i.n)}.</strong> ${i.html}</p>` })));
            if (x.desc) partes.push({ marca: '', titulo: 'Descripción', nivel: 1, grupo: 'desc', html: x.desc });
        } else if (cat === 'clases') {
            trozos(x.html, '', x.n, '');
            (x.rasgos || []).forEach((r) => trozos(r.html, r.id, r.n, r.id));
        } else {
            trozos(x.html, '', x.n, '');
            (x.subrazas || []).forEach((s) => trozos(s.html, '', s.n, s.n));
        }
        return partes;
    }
    function cargarTextos() {
        if (!textos) {
            textos = Promise.all(CATS_TEXTO.map((cat) => cargar(cat).then((d) => [cat, d]).catch(() => [cat, null]))).then((todas) => {
                const lista = [];
                todas.forEach(([cat, d]) => {
                    if (!d) return;
                    (Array.isArray(d) ? d : (d.srd || [])).forEach((x) => partesDe(cat, x).forEach((p, i) => {
                        const t = textoDe(p.html);
                        if (t.length > 2) lista.push({ cat, id: x.id, n: x.n, i, ...p, texto: t, plano: plano(t) });
                    }));
                });
                return lista;
            }).catch((e) => { textos = null; throw e; });
        }
        return textos;
    }
    function buscarEnTextos(lista, c) {
        const toks = c.toks.filter((q) => q.length >= 2);
        if (!toks.length || c.frase.length < 3) return [];
        const hits = [];
        const porFicha = new Map();
        for (const p of lista) {
            if (!toks.every((q) => p.plano.includes(q))) continue;
            const clave = `${p.cat}:${p.id}`;
            const n = porFicha.get(clave) || 0;
            if (n >= 3) continue; // como mucho tres partes de una misma ficha
            porFicha.set(clave, n + 1);
            const enFrase = p.plano.indexOf(c.frase);
            const pos = enFrase >= 0 ? enFrase : p.plano.indexOf(toks[0]);
            hits.push({ tipo: 't', cat: p.cat, id: p.id, marca: p.marca, t: p.titulo, d: p.n, parte: p, pos, frase: enFrase >= 0,
                p: (enFrase >= 0 ? 0 : 2) + (toks.every((q) => plano(p.titulo).includes(q)) ? -1 : 0) + Math.min(pos, 4000) / 8000 });
        }
        return hits.sort((a, b) => a.p - b.p).slice(0, 60);
    }
    // Trozo del texto alrededor de lo encontrado, con lo buscado resaltado.
    function fragmento(h, toks) {
        const t = h.parte.texto;
        let ini = Math.max(0, h.pos - 70);
        let fin = Math.min(t.length, h.pos + 130);
        if (ini > 0) { const s = t.indexOf(' ', ini); if (s > 0 && s < h.pos) ini = s + 1; }
        if (fin < t.length) { const s = t.lastIndexOf(' ', fin); if (s > h.pos) fin = s; }
        return `${ini > 0 ? '…' : ''}${resaltar(t.slice(ini, fin), toks, true)}${fin < t.length ? '…' : ''}`;
    }
    // Marca con <mark> las palabras buscadas (al comienzo de una palabra o, en los textos, en cualquier parte).
    function resaltar(texto, toks, dondeSea = false) {
        const t = String(texto || '').normalize('NFC');
        const n = plano(t);
        if (n.length !== t.length || !toks.length) return esc(t);
        const marca = new Uint8Array(t.length);
        toks.forEach((q) => {
            if (q.length < 2 && !/^[0-9]/.test(q)) return;
            for (let i = n.indexOf(q); i >= 0; i = n.indexOf(q, i + 1)) {
                if (dondeSea || i === 0 || !/[a-z0-9]/.test(n[i - 1])) marca.fill(1, i, i + q.length);
            }
        });
        let out = '';
        let dentro = false;
        for (let i = 0; i < t.length; i++) {
            if (marca[i] && !dentro) { out += '<mark>'; dentro = true; } else if (!marca[i] && dentro) { out += '</mark>'; dentro = false; }
            out += esc(t[i]);
        }
        return out + (dentro ? '</mark>' : '');
    }

    /* -------------------------------------------------------------- recientes */
    function leerRecientes() {
        try { const r = JSON.parse(localStorage.getItem(CLAVE_RECIENTES) || '[]'); return Array.isArray(r) ? r.filter((x) => x && NOMBRES[x.cat] && x.id) : []; } catch { return []; }
    }
    function guardarReciente(r) {
        const x = { tipo: r.tipo === 'e' ? 'e' : 'h', cat: r.cat, id: r.id, marca: r.marca || '', t: String(r.t || ''), d: String(r.d || '') };
        const lista = [x, ...leerRecientes().filter((y) => !(y.cat === x.cat && y.id === x.id && (y.marca || '') === x.marca))].slice(0, 8);
        try { localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(lista)); } catch { /* modo privado */ }
    }

    /* -------------------------------------------------------------- la paleta */
    function crearPaleta() {
        if (paleta) return paleta;
        paleta = document.createElement('div');
        paleta.className = 'fdj-paleta';
        paleta.hidden = true;
        paleta.innerHTML = `<div class="fdj-p-caja" role="dialog" aria-modal="true" aria-label="Buscar en el compendio">
            <div class="fdj-p-buscar"><label class="fdj-p-campo"><span class="fdj-p-lupa" aria-hidden="true">⌕</span>
                <input type="search" placeholder="Conjuro, monstruo, objeto, regla… (también en inglés)" autocomplete="off" spellcheck="false"
                    role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="fdj-p-lista" aria-label="Buscar en el compendio de la Wikidot"></label>
                <button type="button" class="fdj-p-cerrar" aria-label="Cerrar el buscador"><span class="fdj-p-cerrar-k" aria-hidden="true">Esc</span><span class="fdj-p-cerrar-x" aria-hidden="true">Cerrar</span></button></div>
            <div class="fdj-p-filtros" role="group" aria-label="Filtrar por categoría" hidden></div>
            <div class="fdj-p-cuerpo">
                <div class="fdj-p-col"><ul class="fdj-p-lista" id="fdj-p-lista" role="listbox" aria-label="Resultados"></ul><div class="fdj-p-ayuda" hidden></div></div>
                <aside class="fdj-p-ficha" aria-label="Vista previa" hidden></aside>
            </div>
            <p class="fdj-p-sr" aria-live="polite"></p>
            <footer class="fdj-p-pie"><span><kbd>↑</kbd><kbd>↓</kbd> elegir · <kbd>Enter</kbd> abrir · <kbd>${MAC ? '⌘' : 'Ctrl'}</kbd>+<kbd>Enter</kbd> en otra pestaña · <kbd>Esc</kbd> cerrar</span>
                <button type="button" class="fdj-p-ajuste"></button></footer></div>`;
        document.body.appendChild(paleta);
        const input = paleta.querySelector('input');
        let tBuscar = 0;
        input.addEventListener('input', () => { clearTimeout(tBuscar); tBuscar = setTimeout(() => buscar(input.value), 60); });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); mover(1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); mover(-1); }
            else if (e.key === 'PageDown') { e.preventDefault(); mover(6, true); }
            else if (e.key === 'PageUp') { e.preventDefault(); mover(-6, true); }
            else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(tBuscar); if (norm(input.value) !== (ultima ? ultima.clave : '')) buscar(input.value).then(() => elegir(opciones[elegido], e.ctrlKey || e.metaKey)); else elegir(opciones[elegido], e.ctrlKey || e.metaKey); }
        });
        paleta.addEventListener('mousedown', (e) => { if (e.target === paleta) cerrarPaleta(); });
        paleta.querySelector('.fdj-p-cerrar').addEventListener('click', (e) => { e.preventDefault(); cerrarPaleta(); });
        // El foco no sale del cuadro con Tab.
        paleta.addEventListener('keydown', (e) => {
            if (e.key !== 'Tab') return;
            const f = [...paleta.querySelectorAll('input, button:not([hidden]), a[href]')].filter((el) => el.offsetParent !== null);
            if (!f.length) return;
            if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
            else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
        });
        const lista = paleta.querySelector('.fdj-p-lista');
        paleta.querySelector('.fdj-p-ayuda').addEventListener('click', (e) => {
            const ej = e.target.closest('[data-ejemplo]');
            if (ej) { input.value = ej.dataset.ejemplo; buscar(input.value); input.focus(); }
        });
        lista.addEventListener('click', (e) => {
            const li = e.target.closest('[data-i]');
            if (li) elegir(opciones[Number(li.dataset.i)], e.ctrlKey || e.metaKey);
        });
        lista.addEventListener('mousemove', (e) => {
            const li = e.target.closest('[data-i]');
            if (li && Number(li.dataset.i) !== elegido) { elegido = Number(li.dataset.i); pintarElegido(false); }
        });
        paleta.querySelector('.fdj-p-filtros').addEventListener('click', (e) => {
            const b = e.target.closest('[data-filtro]');
            if (!b) return;
            filtro = b.dataset.filtro;
            filtroPorPrefijo = false;
            if (filtro === 'textos') buscarTextos(); else pintar();
            input.focus();
        });
        const ficha = paleta.querySelector('.fdj-p-ficha');
        ficha.addEventListener('click', (e) => {
            const d = e.target.closest('.fdj-dado');
            if (d) {
                const r = tirar(d.dataset.tirada || '');
                const pie = ficha.querySelector('.fdj-tirada');
                if (r && pie) pie.innerHTML = `🎲 <strong>${esc(d.dataset.tirada)}</strong> → ${esc(r.detalle)} = <b>${r.total}</b>`;
                return;
            }
            const a = e.target.closest('a[href]');
            if (a) {
                const o = opciones[elegido];
                if (o && (o.tipo === 'e' || o.tipo === 'h' || o.tipo === 't')) guardarReciente(o);
                cerrarPaleta(false);
            }
        });
        paleta.querySelector('.fdj-p-ajuste').addEventListener('click', () => {
            activa = !activa;
            guardarAjuste(activa);
            if (activa) iniciarMarcas(); else { desmarcar(); ocultar(); }
            pintarAjuste();
        });
        pintarAjuste();
        return paleta;
    }
    function pintarAjuste() {
        if (paleta) paleta.querySelector('.fdj-p-ajuste').textContent = activa ? 'Fichas al pasar el ratón: sí (apagar)' : 'Fichas al pasar el ratón: no (encender)';
    }
    const conFicha = () => window.matchMedia('(min-width: 960px)').matches;
    function abrirPaleta(texto = '') {
        crearPaleta();
        if (paleta.hidden) volverA = document.activeElement;
        ocultar();
        paleta.hidden = false;
        document.documentElement.classList.add('fdj-paleta-abierta');
        const input = paleta.querySelector('input');
        input.value = typeof texto === 'string' ? texto : '';
        filtro = '';
        filtroPorPrefijo = false;
        buscar(input.value);
        input.focus();
        cargarIndice().then(() => { if (!paleta.hidden) buscar(input.value); }).catch(() => {
            paleta.querySelector('.fdj-p-lista').innerHTML = '<li class="fdj-p-vacio">No pude abrir el compendio. Revisa tu conexión.</li>';
        });
    }
    function cerrarPaleta(devolverFoco = true) {
        if (!paleta || paleta.hidden) return;
        paleta.hidden = true;
        document.documentElement.classList.remove('fdj-paleta-abierta');
        clearTimeout(tFicha); pedidoFicha++;
        // El foco vuelve a donde estaba (si ese elemento sigue en la página).
        if (devolverFoco && volverA && volverA.isConnected && typeof volverA.focus === 'function') volverA.focus({ preventScroll: true });
        volverA = null;
    }

    async function buscar(texto) {
        const c = leerConsulta(texto);
        const clave = norm(texto);
        if (!c.toks.length || (c.frase.length < 2 && !/^[0-9]/.test(c.frase))) {
            ultima = { clave, c, filas: [], textos: null };
            pintarInicio(c);
            return;
        }
        let idx;
        try { idx = await cargarIndice(); } catch { return; }
        if (!paleta || norm(paleta.querySelector('input').value) !== clave) return;
        const filas = buscarEnIndice(idx, c);
        if (c.cat) { filtro = c.cat; filtroPorPrefijo = true; } else if (filtroPorPrefijo) { filtro = ''; filtroPorPrefijo = false; }
        ultima = { clave, c, filas, textos: null };
        // Con pocos resultados se busca también dentro de los textos.
        if (filas.length < 6 && c.frase.length >= 3) buscarTextos(true);
        else if (filtro === 'textos' || listaTextos) buscarTextos(true);
        else pintar();
    }
    let listaTextos = null; // los textos, una vez cargados
    async function buscarTextos(sinCambiarFiltro = false) {
        const u = ultima;
        if (!u || !u.c.toks.length) return;
        if (!sinCambiarFiltro) { filtro = 'textos'; filtroPorPrefijo = false; }
        if (listaTextos) { u.textos = buscarEnTextos(listaTextos, u.c); pintar(); return; }
        u.textos = 'cargando';
        pintar();
        try { listaTextos = await cargarTextos(); } catch { u.textos = 'error'; if (u === ultima) pintar(); return; }
        u.textos = buscarEnTextos(listaTextos, u.c);
        if (u === ultima && paleta && !paleta.hidden) pintar();
    }

    // Una fila de resultado (ficha, título o texto) como opción de la lista.
    function filaHtml(o, i, toks) {
        const etq = `<span class="fdj-t-tag">${esc(NOMBRES[o.cat] || o.cat)}</span>${esOpcional(o) ? ' <span class="fdj-t-tag fdj-t-opcional">Opcional</span>' : ''}`;
        if (o.tipo === 't') {
            return `<li class="fdj-p-op fdj-p-op-texto" role="option" id="fdj-op-${i}" data-i="${i}"><span class="fdj-p-tit"><strong>${esc(o.d)}</strong>${o.t && o.t !== o.d ? ` <span class="fdj-p-donde">› ${esc(o.t)}</span>` : ''} ${etq}</span>
                <span class="fdj-p-frag">${fragmento(o, toks)}</span></li>`;
        }
        const en = o.tipo === 'e' && o.en && norm(o.en) !== norm(o.t) ? ` <span class="fdj-p-en" lang="en">${resaltar(o.en, toks)}</span>` : '';
        const sub = o.tipo === 'h' ? `en ${esc(o.d)}` : (o.d && norm(o.d) !== norm(NOMBRES[o.cat]) ? resaltar(o.d, toks) : '');
        return `<li class="fdj-p-op" role="option" id="fdj-op-${i}" data-i="${i}"><span class="fdj-p-tit"><strong>${resaltar(o.t, toks)}</strong>${en} ${etq}</span>${sub ? `<small>${sub}</small>` : ''}</li>`;
    }
    function pintarInicio(c) {
        crearPaleta();
        const lista = paleta.querySelector('.fdj-p-lista');
        paleta.querySelector('.fdj-p-filtros').hidden = true;
        const rec = leerRecientes();
        opciones = rec.map((r) => ({ ...r }));
        elegido = 0;
        const ayuda = `<p>Busca por nombre (también en inglés), por tipo («evocación 3», «poción rara», «muerto viviente VD 2») o con
            <kbd>conjuro:</kbd> <kbd>monstruo:</kbd> <kbd>regla:</kbd> delante para mirar una sola categoría. Aunque te equivoques en una letra, lo encuentra.</p>
            <p class="fdj-p-ejemplos">${EJEMPLOS.map((x) => `<button type="button" data-ejemplo="${esc(x)}">${esc(x)}</button>`).join('')}</p>`;
        lista.innerHTML = `${rec.length ? `<li class="fdj-p-grupo" role="presentation" aria-hidden="true">Abiertos hace poco</li>${opciones.map((o, i) => filaHtml(o, i, [])).join('')}` : ''}
            ${c && c.frase.length === 1 ? '<li class="fdj-p-vacio" role="presentation">Escribe al menos dos letras.</li>' : ''}`;
        const caja = paleta.querySelector('.fdj-p-ayuda');
        caja.innerHTML = ayuda;
        caja.hidden = false;
        anunciar(rec.length ? `${rec.length} abiertos hace poco` : '');
        pintarElegido();
    }
    function pintar() {
        const u = ultima;
        if (!paleta || !u) return;
        const { c, filas } = u;
        const toks = c.toks;
        const lista = paleta.querySelector('.fdj-p-lista');
        const filtros = paleta.querySelector('.fdj-p-filtros');
        paleta.querySelector('.fdj-p-ayuda').hidden = true;
        const txt = Array.isArray(u.textos) ? u.textos : [];
        // Cuentas por categoría (fichas + títulos) para los filtros.
        const cuenta = {};
        filas.forEach((f) => { cuenta[f.cat] = (cuenta[f.cat] || 0) + 1; });
        const cats = Object.keys(PLURAL).filter((k) => cuenta[k]);
        if (filtro && filtro !== 'textos' && filtro !== 'titulos' && !cuenta[filtro] && !c.cat) filtro = '';
        filtros.hidden = false;
        filtros.innerHTML = [`<button type="button" data-filtro="" aria-pressed="${!filtro}">Todo <b>${filas.length}</b></button>`,
            ...cats.map((k) => `<button type="button" data-filtro="${k}" aria-pressed="${filtro === k}">${PLURAL[k]} <b>${cuenta[k]}</b></button>`),
            `<button type="button" data-filtro="textos" aria-pressed="${filtro === 'textos'}">En los textos${Array.isArray(u.textos) ? ` <b>${txt.length}</b>` : ''}</button>`].join('');
        opciones = [];
        const bloques = [];
        const grupo = (titulo, items, max, verMas) => {
            if (!items.length) return;
            const vis = items.slice(0, max);
            let h = `<li class="fdj-p-grupo" role="presentation" aria-hidden="true">${esc(titulo)} <b>${items.length}</b></li>`;
            vis.forEach((o) => { h += filaHtml(o, opciones.length, toks); opciones.push(o); });
            if (items.length > max && verMas) {
                const o = { tipo: 'mas', filtro: verMas, t: verMas === 'titulos' ? `Ver los ${items.length} resultados dentro de las fichas` : verMas === 'textos' ? `Ver los ${items.length} resultados en los textos` : `Ver los ${items.length} ${titulo.toLowerCase()}` };
                h += `<li class="fdj-p-op fdj-p-mas" role="option" id="fdj-op-${opciones.length}" data-i="${opciones.length}">${esc(o.t)} →</li>`;
                opciones.push(o);
            }
            bloques.push({ p: items[0].p, h });
        };
        if (filtro === 'textos') {
            if (u.textos === 'cargando') bloques.push({ p: 0, h: '<li class="fdj-p-vacio" role="presentation">Buscando dentro de todos los textos…</li>' });
            else if (u.textos === 'error') bloques.push({ p: 0, h: '<li class="fdj-p-vacio" role="presentation">No pude abrir los textos. Revisa tu conexión.</li>' });
            else grupo('En los textos', txt, 60);
        } else {
            const enCat = filtro ? filas.filter((f) => f.cat === filtro) : filas;
            if (filtro === 'titulos') grupo('Dentro de las fichas', filas.filter((f) => f.tipo === 'h'), 80);
            else if (filtro) {
                grupo(PLURAL[filtro], enCat.filter((f) => f.tipo === 'e'), 80);
                grupo('Dentro de las fichas', enCat.filter((f) => f.tipo === 'h'), 80);
            } else {
                Object.keys(PLURAL).forEach((k) => grupo(PLURAL[k], filas.filter((f) => f.tipo === 'e' && f.cat === k), 5, k));
                grupo('Dentro de las fichas', filas.filter((f) => f.tipo === 'h'), 5, 'titulos');
                // Los grupos van en el orden de su mejor resultado: el primero de todos queda arriba.
                bloques.sort((a, b) => a.p - b.p);
                if (u.textos === 'cargando') bloques.push({ p: 99, h: '<li class="fdj-p-vacio" role="presentation">Buscando también dentro de los textos…</li>' });
                else if (txt.length) grupo('En los textos', txt, 4, 'textos');
            }
            if (!filtro && !Array.isArray(u.textos) && u.textos !== 'cargando') {
                const o = { tipo: 'textos', t: `Buscar «${c.texto}» dentro de todos los textos` };
                bloques.push({ p: 100, h: `<li class="fdj-p-op fdj-p-mas" role="option" id="fdj-op-${opciones.length}" data-i="${opciones.length}">${esc(o.t)} →</li>` });
                opciones.push(o);
            }
        }
        if (!opciones.length && u.textos !== 'cargando') {
            bloques.push({ p: 0, h: `<li class="fdj-p-vacio" role="presentation">Sin resultados para «${esc(c.texto)}».${Array.isArray(u.textos) ? '' : ' Prueba a buscar dentro de los textos.'}</li>` });
        }
        // Página de resultados de la Wikidot (incluye el índice de la wiki en inglés).
        const todo = { tipo: 'todo', t: 'Ver todos los resultados, también los de la wiki en inglés' };
        bloques.push({ p: 101, h: `<li class="fdj-p-op fdj-p-mas fdj-p-todo" role="option" id="fdj-op-${opciones.length}" data-i="${opciones.length}">${esc(todo.t)} →</li>` });
        opciones.push(todo);
        // Los «Ver los N…» de la lista ya ordenada se numeran de nuevo en el orden en que se ven.
        lista.innerHTML = bloques.map((b) => b.h).join('');
        const orden = [...lista.querySelectorAll('[data-i]')].map((li) => Number(li.dataset.i));
        opciones = orden.map((k) => opciones[k]);
        lista.querySelectorAll('[data-i]').forEach((li, k) => { li.dataset.i = String(k); li.id = `fdj-op-${k}`; });
        elegido = 0;
        const n = filtro === 'textos' ? txt.length : (filtro ? filas.filter((f) => f.cat === filtro).length : filas.length);
        anunciar(u.textos === 'cargando' && filtro === 'textos' ? 'Buscando en los textos…' : `${n} ${n === 1 ? 'resultado' : 'resultados'}`);
        pintarElegido();
    }
    let tAnuncio = 0;
    function anunciar(t) {
        clearTimeout(tAnuncio);
        tAnuncio = setTimeout(() => { if (paleta) paleta.querySelector('.fdj-p-sr').textContent = t; }, 500);
    }
    function mover(d, saltar = false) {
        if (!opciones.length) return;
        elegido = saltar ? Math.max(0, Math.min(opciones.length - 1, elegido + d)) : (elegido + d + opciones.length) % opciones.length;
        pintarElegido();
    }
    function pintarElegido(desplazar = true) {
        if (!paleta) return;
        const input = paleta.querySelector('input');
        let actual = null;
        paleta.querySelectorAll('.fdj-p-lista [data-i]').forEach((li) => {
            const si = Number(li.dataset.i) === elegido;
            li.setAttribute('aria-selected', String(si));
            if (si) actual = li;
        });
        if (actual) {
            input.setAttribute('aria-activedescendant', actual.id);
            if (desplazar) actual.scrollIntoView({ block: 'nearest' });
        } else input.removeAttribute('aria-activedescendant');
        programarFicha();
    }
    function destinoDeOpcion(o) {
        if (o.tipo === 'todo') return `${enWikidot ? '' : `${cfg.base}wikidot/`}#/buscar/${encodeURIComponent(ultima ? ultima.c.texto : '')}`;
        return rutaFicha(o.cat, o.id, o.marca);
    }
    function elegir(o, otraPestaña = false) {
        if (!o) return;
        if (o.tipo === 'mas') { filtro = o.filtro; filtroPorPrefijo = false; if (filtro === 'textos') buscarTextos(); else pintar(); return; }
        if (o.tipo === 'textos') { buscarTextos(); return; }
        const destino = destinoDeOpcion(o);
        if (o.tipo !== 'todo') guardarReciente(o);
        if (otraPestaña) {
            const url = enWikidot ? new URL(destino, location.href).href : destino;
            window.open(url, '_blank', 'noopener');
            return;
        }
        cerrarPaleta(false);
        if (enWikidot) location.hash = destino.slice(destino.indexOf('#')); else location.href = destino;
    }

    /* -------------------------------------------------------------- vista previa (pantallas anchas) */
    function programarFicha() {
        if (!paleta) return;
        const ficha = paleta.querySelector('.fdj-p-ficha');
        const o = opciones[elegido];
        const ver = conFicha();
        paleta.querySelector('.fdj-p-caja').classList.toggle('fdj-p-con-ficha', ver);
        ficha.hidden = !ver;
        clearTimeout(tFicha);
        if (!ver) return;
        if (!o || !['e', 'h', 't'].includes(o.tipo)) {
            pedidoFicha++;
            ficha.innerHTML = '<p class="fdj-p-ficha-vacia">Aquí se ve la ficha del resultado elegido: muévete con <kbd>↑</kbd> <kbd>↓</kbd> o pasa el ratón por la lista.</p>';
            return;
        }
        tFicha = setTimeout(() => pintarFicha(o), 70);
    }
    // Sección de un texto desde un título hasta el siguiente del mismo nivel (o más alto).
    function seccion(partes, k) {
        const p = partes[k];
        let html = p.html;
        for (let j = k + 1; j < partes.length && partes[j].grupo === p.grupo && partes[j].nivel > p.nivel; j++) html += partes[j].html;
        return html;
    }
    function marcarEn(raiz, toks) {
        if (!toks.length) return;
        const paso = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
        const nodos = [];
        while (paso.nextNode()) nodos.push(paso.currentNode);
        nodos.forEach((n) => {
            const html = resaltar(n.nodeValue, toks, true);
            if (!html.includes('<mark>')) return;
            const s = document.createElement('span');
            s.innerHTML = html;
            n.replaceWith(...s.childNodes);
        });
    }
    async function pintarFicha(o) {
        const mio = ++pedidoFicha;
        const ficha = paleta.querySelector('.fdj-p-ficha');
        let f = null;
        try { f = (await cargarIndice()).porClave.get(`${o.cat}:${o.id}`) || null; } catch { f = null; }
        if (mio !== pedidoFicha) return;
        const [, , n, en, resumen] = f || [o.cat, o.id, o.tipo === 'e' ? o.t : o.d, '', ''];
        const titulo = o.tipo === 'e' ? '' : o.t;
        const cab = `<header class="fdj-t-cab"><a href="${esc(rutaFicha(o.cat, o.id, o.marca))}" class="fdj-t-nombre">${esc(titulo || n)}</a>
            <span class="fdj-t-tag">${esc(NOMBRES[o.cat] || o.cat)}</span>${esOpcional(o) ? ' <span class="fdj-t-tag fdj-t-opcional">Opcional</span>' : ''}
            ${titulo ? `<small class="fdj-t-en">en ${esc(n)}</small>` : `${en && en !== n ? `<small class="fdj-t-en" lang="en">${esc(en)}</small>` : ''}${resumen && norm(resumen) !== norm(NOMBRES[o.cat]) && !['conjuros', 'monstruos'].includes(o.cat) ? `<p class="fdj-t-resumen">${esc(resumen)}</p>` : ''}`}</header>`;
        ficha.innerHTML = `${cab}<div class="fdj-t-cuerpo"><p class="fdj-t-cargando">Abriendo la ficha…</p></div>`;
        let x = null;
        try { x = await entradaCompleta(o.cat, o.id); } catch { x = null; }
        if (mio !== pedidoFicha || !paleta || paleta.hidden) return;
        const cuerpo = ficha.querySelector('.fdj-t-cuerpo');
        if (!x) { cuerpo.innerHTML = '<p class="fdj-t-cargando">No pude abrir esta ficha.</p>'; return; }
        let html = '';
        if (o.tipo === 't' || (o.tipo === 'h' && o.marca)) {
            const partes = partesDe(o.cat, x);
            const k = o.tipo === 't' ? o.parte.i : partes.findIndex((p) => p.marca === o.marca);
            if (k >= 0 && partes[k]) html = `<div class="fdj-t-texto">${recortar(seguro(seccion(partes, k)), 2600)}</div>`;
        }
        if (!html) {
            if (o.cat === 'monstruos') html = cuerpoMonstruo(x);
            else if (o.cat === 'conjuros') html = cuerpoConjuro(x);
            else html = `<div class="fdj-t-texto">${recortar(seguro(x.html || ''), 2600)}</div>`;
        }
        cuerpo.innerHTML = `${html}<p class="fdj-tirada" aria-live="polite"></p>
            <a class="fdj-t-abrir" href="${esc(rutaFicha(o.cat, o.id, o.marca))}">Abrir en la Wikidot →</a>`;
        if (o.tipo === 't' && ultima) marcarEn(cuerpo.querySelector('.fdj-t-texto') || cuerpo, ultima.c.toks);
        ficha.scrollTop = 0;
    }
    window.addEventListener('resize', () => { if (paleta && !paleta.hidden) programarFicha(); });

    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
            const t = e.target;
            if (t && (t.tagName === 'TEXTAREA' || t.isContentEditable)) return; // los editores siguen con su atajo
            e.preventDefault();
            if (paleta && !paleta.hidden) cerrarPaleta(); else abrirPaleta();
            return;
        }
        if (e.key === 'Escape') {
            if (paleta && !paleta.hidden) { e.preventDefault(); cerrarPaleta(); return; }
            if (tarjeta && !tarjeta.hidden) ocultar();
        }
    });

    // Para otras páginas: window.FavorConsulta.abrir() abre el buscador (p. ej., desde un botón)
    // y window.FavorConsulta.buscar(texto) devuelve los resultados del motor.
    // La página de resultados de la Wikidot (#/buscar/…) usa el mismo motor: fichas y títulos ordenados.
    async function buscarPublico(texto) {
        const c = leerConsulta(texto);
        if (!c.toks.length) return [];
        const cat = c.cat && c.cat !== 'textos' ? c.cat : '';
        return buscarEnIndice(await cargarIndice(), c).filter((f) => !cat || f.cat === cat)
            .map(({ tipo, cat: k, id, marca, t, en, d, p }) => ({ tipo, cat: k, id, marca, t, en, d, p }));
    }
    window.FavorConsulta = { abrir: abrirPaleta, buscar: buscarPublico, atajo: MAC ? '⌘ K' : 'Ctrl K' };
    iniciarMarcas();
})();
