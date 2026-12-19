/* Favor de Jack · Consulta rápida, en todas las páginas del sitio.

   · Ctrl + K (⌘ + K en Mac) abre un buscador del compendio de la Wikidot: nombres y
     encabezados de los textos (reglas, rasgos de clase, rasgos de monstruos).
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

    /* -------------------------------------------------------------- buscador (Ctrl + K) */
    let paleta = null;
    let volverA = null; // elemento que tenía el foco antes de abrir el buscador
    let resultados = [];
    let elegido = 0;
    const MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');

    function crearPaleta() {
        if (paleta) return paleta;
        paleta = document.createElement('div');
        paleta.className = 'fdj-paleta';
        paleta.hidden = true;
        paleta.innerHTML = `<div class="fdj-p-caja" role="dialog" aria-modal="true" aria-label="Buscar en el compendio">
            <label class="fdj-p-buscar"><span class="fdj-p-lupa" aria-hidden="true">⌕</span>
                <input type="search" placeholder="Conjuro, monstruo, objeto, regla o encabezado…" autocomplete="off" spellcheck="false" aria-label="Buscar en el compendio de la Wikidot"></label>
            <ul class="fdj-p-lista" role="listbox"></ul>
            <footer class="fdj-p-pie"><span><kbd>↑</kbd><kbd>↓</kbd> elegir · <kbd>Enter</kbd> abrir · <kbd>Esc</kbd> cerrar</span>
                <button type="button" class="fdj-p-ajuste"></button></footer></div>`;
        document.body.appendChild(paleta);
        const input = paleta.querySelector('input');
        input.addEventListener('input', () => buscar(input.value));
        input.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); mover(1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); mover(-1); }
            else if (e.key === 'Enter') { e.preventDefault(); abrir(resultados[elegido]); }
        });
        paleta.addEventListener('mousedown', (e) => { if (e.target === paleta) cerrarPaleta(); });
        paleta.querySelector('.fdj-p-lista').addEventListener('click', (e) => {
            const li = e.target.closest('[data-i]');
            if (li) abrir(resultados[Number(li.dataset.i)]);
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
    function abrirPaleta() {
        crearPaleta();
        if (paleta.hidden) volverA = document.activeElement;
        ocultar();
        paleta.hidden = false;
        document.documentElement.classList.add('fdj-paleta-abierta');
        const input = paleta.querySelector('input');
        input.value = '';
        buscar('');
        input.focus();
        cargarIndice().then(() => buscar(input.value)).catch(() => {
            paleta.querySelector('.fdj-p-lista').innerHTML = '<li class="fdj-p-vacio">No pude abrir el compendio. Revisa tu conexión.</li>';
        });
    }
    function cerrarPaleta() {
        if (!paleta || paleta.hidden) return;
        paleta.hidden = true;
        document.documentElement.classList.remove('fdj-paleta-abierta');
        // El foco vuelve a donde estaba (si ese elemento sigue en la página).
        if (volverA && volverA.isConnected && typeof volverA.focus === 'function') volverA.focus({ preventScroll: true });
        volverA = null;
    }
    function puntaje(texto, q) {
        const t = norm(texto);
        if (!q || !t) return -1;
        if (t === q) return 0;
        if (t.startsWith(q)) return 1;
        if (t.includes(` ${q}`)) return 2;
        return t.includes(q) ? 3 : -1;
    }
    async function buscar(texto) {
        const lista = paleta.querySelector('.fdj-p-lista');
        const q = norm(texto);
        if (q.length < 2) {
            resultados = [];
            lista.innerHTML = `<li class="fdj-p-vacio">Escribe al menos dos letras. Busca en los ${''}conjuros, objetos mágicos, monstruos, reglas y clases de la Wikidot.</li>`;
            return;
        }
        let idx;
        try { idx = await cargarIndice(); } catch { return; }
        if (norm(paleta.querySelector('input').value) !== q) return;
        const res = [];
        idx.e.forEach((f) => {
            const p = Math.min(...[f[2], f[3], ...(f[6] || [])].map((n) => { const v = puntaje(n, q); return v < 0 ? 99 : v; }));
            if (p < 99) res.push({ p, f });
        });
        idx.h.forEach((h) => { const p = puntaje(h[3], q); if (p >= 0) res.push({ p: p + 0.5, h }); });
        res.sort((a, b) => a.p - b.p || (a.f ? a.f[2] : a.h[3]).localeCompare(b.f ? b.f[2] : b.h[3], 'es'));
        resultados = res.slice(0, 14);
        elegido = 0;
        lista.innerHTML = resultados.length ? resultados.map((r, i) => (r.f
            ? `<li role="option" data-i="${i}"><strong>${esc(r.f[2])}</strong> <span class="fdj-t-tag">${esc(NOMBRES[r.f[0]] || r.f[0])}</span><small>${esc(r.f[4])}</small></li>`
            : `<li role="option" data-i="${i}"><strong>${esc(r.h[3])}</strong> <span class="fdj-t-tag">${esc(NOMBRES[r.h[0]] || r.h[0])}</span><small>en ${esc(r.h[4])}</small></li>`)).join('')
            : '<li class="fdj-p-vacio">Sin resultados.</li>';
        mover(0);
    }
    function mover(d) {
        if (!resultados.length) return;
        elegido = (elegido + d + resultados.length) % resultados.length;
        paleta.querySelectorAll('.fdj-p-lista [data-i]').forEach((li) => {
            const si = Number(li.dataset.i) === elegido;
            li.setAttribute('aria-selected', String(si));
            if (si) li.scrollIntoView({ block: 'nearest' });
        });
    }
    function abrir(r) {
        if (!r) return;
        const destino = r.f ? rutaFicha(r.f[0], r.f[1]) : rutaFicha(r.h[0], r.h[1], r.h[2]);
        cerrarPaleta();
        if (enWikidot) location.hash = destino; else location.href = destino;
    }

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

    // Para otras páginas: window.FavorConsulta.abrir() abre el buscador (p. ej., desde un botón).
    window.FavorConsulta = { abrir: abrirPaleta, atajo: MAC ? '⌘ K' : 'Ctrl K' };
    iniciarMarcas();
})();
