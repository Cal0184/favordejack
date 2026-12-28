/* Favor de Jack · Wikidot — compendio 5e (SRD 5.1) en español.
   Página de una sola vista: la dirección (#/categoria/id) decide qué se muestra.
   Los datos son JSON estáticos en ../data/ y se cargan solo cuando hacen falta. */
(() => {
    'use strict';

    const boot = JSON.parse(document.getElementById('wd-boot').textContent || '{}');
    const $wd = document.getElementById('wd');
    const $vista = document.getElementById('wd-vista');
    const $tabs = document.getElementById('wd-tabs');
    const $q = document.getElementById('wd-q');
    const $toast = document.getElementById('wd-toast');

    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const norm = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    // Igual que ancla() de herramientas/indice.py: el índice de búsqueda enlaza a estas anclas.
    const ancla = (v) => norm(v).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    /* -------------------------------------------------------------- categorías
       El orden es el del índice de la portada: se lee de arriba abajo, columna a columna. */
    const CATS = [
        { id: 'conjuros', n: 'Conjuros', d: 'Conjuros con filtros por clase, nivel y escuela.' },
        { id: 'clases', n: 'Clases', d: 'Todas las clases, con sus rasgos por nivel y sus subclases.' },
        { id: 'razas', n: 'Razas y linajes', corto: 'Razas', d: 'Razas y linajes, con sus subrazas y variantes.' },
        { id: 'trasfondos', n: 'Trasfondos', d: 'Trasfondos de personaje.' },
        { id: 'dotes', n: 'Dotes', d: 'Dotes generales y raciales.' },
        { id: 'objetos', n: 'Objetos mágicos', d: 'Objetos mágicos por tipo, rareza y sintonía.' },
        { id: 'equipo', n: 'Equipamiento', corto: 'Equipo', ico: 'escudo', d: 'Armas, armaduras, herramientas, venenos y equipo de aventurero.' },
        { id: 'monstruos', n: 'Bestiario', d: 'Los 317 monstruos, con filtros por tipo, tamaño y desafío.' },
        { id: 'reglas', n: 'Reglas', d: 'Combate, magia, condiciones, equipo y herramientas del DM.' },
        { id: 'varios', n: 'Varios', d: 'Compañeros, dones y otras reglas.' },
    ];
    const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));
    // Reglas opcionales de 2014: las dotes (toda la categoría), la multiclase y el capítulo que las
    // reúne; dentro de los textos, las «Variante: …» y las frases que empiezan con «Opcionalmente»
    // (marcarOpcionales). consulta.js tiene la misma lista para el buscador rápido.
    const REGLAS_OPCIONALES = new Set(['dotes', 'multiclase', 'opciones-de-personalizacion']);
    const esOpcional = (cat, id = '') => cat === 'dotes' || (cat === 'reglas' && REGLAS_OPCIONALES.has(id));
    const OPCIONAL = '<span class="wd-tag wd-opcional" title="Regla opcional: se usa solo si el DM lo permite">Opcional</span>';
    const BIBLIO = { id: 'biblioteca', n: 'Biblioteca del gremio', corto: 'Biblioteca', d: 'Fichas en español' };
    const privadas = new Map();   // «cat/id» → resumen de la entrada privada (solo admin)
    const refIndice = new Map();  // «cat/id» → entrada del índice de la wiki
    // Símbolos grabados de assets/iconos.svg (uno por categoría y algunos de datos); son adorno.
    const ICONOS = boot.iconos || 'assets/iconos.svg';
    const ico = (id, clase = '') => `<svg class="wd-ico${clase ? ' ' + clase : ''}" aria-hidden="true" focusable="false"><use href="${esc(ICONOS)}#ico-${id}"></use></svg>`;
    // Línea de adorno: con el dado de veinte caras (hitos) o con un rombo.
    const regla = (dado = true) => (dado ? `<div class="wd-regla" aria-hidden="true">${ico('d20')}</div>` : '<div class="wd-regla wd-regla-rombo" aria-hidden="true"><i></i></div>');

    /* -------------------------------------------------------------- datos */
    const cache = {};
    function cargar(cat) {
        if (!cache[cat]) {
            cache[cat] = fetch(boot.datos[cat], { credentials: 'same-origin' })
                .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
                .catch((e) => { delete cache[cat]; throw e; });
        }
        return cache[cat];
    }
    // Lista plana de entradas con página propia, por categoría.
    function entradas(cat, d) {
        if (cat === 'clases') return d.srd;
        if (['razas', 'trasfondos', 'dotes', 'objetos', 'monstruos'].includes(cat)) return d.srd;
        if (cat === 'varios') return [];
        return d;
    }

    /* -------------------------------------------------------------- HTML seguro
       El HTML de los datos ya viene limpio desde el constructor; aun así se pasa por
       una lista blanca antes de insertarlo. */
    const TAGS = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD', 'CAPTION', 'H2', 'H3', 'H4', 'H5', 'BLOCKQUOTE', 'HR', 'SPAN', 'A', 'DIV']);
    const ATTRS = { SPAN: ['class', 'data-tirada'], A: ['data-wd'], TD: ['colspan', 'rowspan'], TH: ['colspan', 'rowspan'] };
    function seguro(html) {
        // Algunos textos del SRD traen «\n» escrito como texto: es un salto de línea, no se muestra.
        const doc = new DOMParser().parseFromString(`<div>${String(html || '').replace(/\\n/g, '\n')}</div>`, 'text/html');
        const raiz = doc.body.firstChild;
        (function limpiar(nodo) {
            [...nodo.childNodes].forEach((h) => {
                if (h.nodeType === 3) return;
                if (h.nodeType !== 1 || !TAGS.has(h.tagName)) { h.replaceWith(doc.createTextNode(h.textContent || '')); return; }
                const ok = ATTRS[h.tagName] || [];
                [...h.attributes].forEach((a) => { if (!ok.includes(a.name)) h.removeAttribute(a.name); });
                if (h.tagName === 'SPAN' && h.getAttribute('class') !== 'wd-dado') h.removeAttribute('class');
                if (h.tagName === 'A') { h.setAttribute('href', ruta(h.getAttribute('data-wd') || '')); }
                limpiar(h);
            });
        })(raiz);
        // Las tablas se envuelven para poder desplazarlas en el móvil.
        raiz.querySelectorAll('table').forEach((t) => {
            const w = doc.createElement('div'); w.className = 'wd-tabla'; t.replaceWith(w); w.appendChild(t);
        });
        return raiz.innerHTML;
    }
    // «conjuros:bola-de-fuego» o «clases:mago#r-abc» → «#/conjuros/bola-de-fuego»
    function ruta(destino) {
        const m = /^([a-z]+):([a-z0-9-]+)(?:#([a-z0-9-]+))?$/.exec(destino);
        if (!m || !CAT[m[1]]) return '#/';
        return `#/${m[1]}/${m[2]}${m[3] ? '/' + m[3] : ''}`;
    }

    /* -------------------------------------------------------------- piezas comunes */
    // En la portada no se repiten las nueve categorías (ya están en el índice): solo los accesos extra.
    function pestañas(actual, portada = false) {
        // La Biblioteca del gremio ya no es una sección: cada ficha vive en su categoría (Cal, 24-12-2026).
        const extras = [];
        const lista = portada ? extras : [...CATS, ...extras];
        $tabs.setAttribute('aria-label', portada ? 'Accesos' : 'Categorías');
        $tabs.innerHTML = lista.map((c) => `<a href="#/${c.id}"${c.id === actual ? ' aria-current="page"' : ''}>${ico(c.ico || c.id)}<span>${esc(c.corto || c.n)}</span></a>`).join('');
        $tabs.hidden = !lista.length;
        // En pantallas estrechas la categoría actual queda a la vista dentro de la tira.
        const cur = $tabs.querySelector('[aria-current]');
        $tabs.scrollLeft = cur && $tabs.scrollWidth > $tabs.clientWidth ? cur.offsetLeft - ($tabs.clientWidth - cur.offsetWidth) / 2 : 0;
    }
    // Ruta de migas; en el móvil se ve en su lugar «‹ Volver a …» (primera parte con enlace).
    function migas(partes) {
        const sep = '<span class="wd-sep" aria-hidden="true">›</span>';
        const padre = [...partes].reverse().find(([, h]) => h); // el más cercano: una subclase vuelve a su clase
        return `<div class="wd-ruta"><a class="wd-volver" href="${padre ? padre[1] : '#/'}">${padre ? `Volver a ${esc(padre[0])}` : 'Volver al índice'}</a>
            <nav class="wd-migas" aria-label="Ruta"><a href="#/">Inicio</a>${partes.map(([t, h]) => h ? `${sep}<a href="${h}">${esc(t)}</a>` : `${sep}<span aria-current="page">${esc(t)}</span>`).join('')}</nav></div>`;
    }
    // Cabecera de una sección (listas): emblema de la categoría, título y descripción.
    function cabecera(c, desc = c.d, emblema = c.ico || c.id) {
        return `<header class="wd-seccion">${emblema ? ico(emblema, 'wd-emblema') : ''}<div><h2>${esc(c.n)}${c.id && esOpcional(c.id) ? ` ${OPCIONAL}` : ''}</h2>${desc ? `<p>${esc(desc)}</p>` : ''}</div></header>${regla()}`;
    }
    // Cabecera de una ficha: emblema, nombre, nombre original en cursiva y línea de tipo (ya en HTML).
    function cabFicha(emblema, nombre, en, lineaHtml = '') {
        return `<header class="wd-ficha-cab">${ico(emblema, 'wd-emblema')}<div class="wd-ficha-tit"><h2>${esc(nombre)}</h2>
            ${en && en !== nombre ? `<p class="wd-en" lang="en">${esc(en)}</p>` : ''}${lineaHtml ? `<p class="wd-linea">${lineaHtml}</p>` : ''}</div></header>`;
    }
    // Enlace externo: se distingue del local por el icono ↗ y por un texto para lectores de pantalla.
    const EXT = '<span class="wd-ext-ico" aria-hidden="true">↗</span><span class="wd-sr"> (abre otra pestaña, en inglés)</span>';
    // Solo el DM ve el enlace a la página de origen (para comparar); para leer nadie sale de Bonfyr.
    function enlaceOriginal(url, texto = 'Página de origen (dnd5e.wikidot.com)') {
        return url && boot.admin ? `<a class="wd-ext" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(texto)}${EXT}</a>` : '';
    }
    // Dónde se lee una entrada: siempre en Bonfyr. Su ficha de la biblioteca (en su categoría o, si
    // el índice la puso en otra, donde esté); sin sesión o sin ficha, esa misma página lo explica.
    function fichaLocal(cat, id) {
        if (privadas.has(`${cat}/${id}`)) return `#/p/${cat}/${id}`;
        const otra = CATS.find((c) => privadas.has(`${c.id}/${id}`));
        return `#/p/${otra ? otra.id : cat}/${id}`;
    }
    const fichaDe = (cat, id) => privadas.get(`${cat}/${id}`) || CATS.map((c) => privadas.get(`${c.id}/${id}`)).find(Boolean) || null;
    // Índice de lo que no está en el SRD: nombre traducido y enlace a la wiki, agrupado.
    function itemIndice(x, cat) {
        const sub = x.n !== x.en ? ` <small lang="en">${esc(x.en)}</small>` : '';
        if (!x.id) return `<li><span class="wd-sin-ficha">${esc(x.n)}</span>${sub}</li>`;
        const p = fichaDe(cat, x.id);
        return `<li class="${p ? 'wd-tiene' : ''}"><a href="${esc(fichaLocal(cat, x.id))}">${esc(p ? p.n : x.n)}</a>${sub}</li>`;
    }
    function indice(lista, titulo, ocultar = new Set(), cat = '') {
        const items = (lista || []).filter((x) => !ocultar.has(x.en));
        if (!items.length) return '';
        items.forEach((x) => { if (x.id && cat) refIndice.set(`${cat}/${x.id}`, x); });
        const grupos = new Map();
        items.forEach((x) => { const g = x.grupo || 'Otras'; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(x); });
        return `<section class="wd-indice"><h2>${esc(titulo)}</h2>
            <p class="wd-nota">${boot.lector ? 'Toca un nombre para leer su ficha en español.' : 'Inicia sesión para leer estas fichas en español.'}</p>
            ${[...grupos].map(([g, xs]) => `<div class="wd-grupo"><h3>${esc(g)}</h3><ul>${xs.map((x) => itemIndice(x, cat)).join('')}</ul></div>`).join('')}
        </section>`;
    }
    function error(msg) {
        $vista.innerHTML = `<p class="wd-error">${esc(msg)}</p>`;
    }
    function titulo(t) { document.title = `${t ? t + ' · ' : ''}Wikidot · Favor de Jack`; }

    /* -------------------------------------------------------------- portada */
    async function vistaInicio() {
        pestañas('', true);
        titulo('');
        // Índice de nueve entradas: cada una es un solo enlace (emblema, nombre, descripción y cuenta).
        $vista.innerHTML = `<div class="wd-portada">
            <h2 class="wd-sr">Secciones del compendio</h2>
            <ul class="wd-entradas">${CATS.map((c) => `<li><a class="wd-entrada" href="#/${c.id}">
                ${ico(c.ico || c.id, 'wd-entrada-ico')}
                <span class="wd-entrada-txt"><span class="wd-entrada-n">${esc(c.n)}${esOpcional(c.id) ? ` ${OPCIONAL}` : ''}</span><span class="wd-entrada-d">${esc(c.d)}</span>
                <span class="wd-entrada-num" data-num="${c.id}"></span></span>
                <span class="wd-chevron" aria-hidden="true">›</span></a></li>`).join('')}</ul>
            ${regla(false)}
            <section class="wd-colofon" aria-label="Consulta rápida">
                <p class="wd-nota">Consulta rápida: pulsa <kbd>Ctrl</kbd> + <kbd>K</kbd> en cualquier página del sitio para buscar aquí, y pasa el ratón
                (o toca, en el móvil) por un conjuro, objeto mágico, estado o monstruo para ver su ficha sin salir de la página.</p>
            </section></div>`;
        // Cuentas sin bloquear la portada (el bestiario se cuenta con el índice, que pesa menos).
        const datosDe = (c) => (c === 'equipo' ? cargar('objetos').then((d) => ({ srd: (d.indice || []).filter((x) => EQUIPO.includes(x.id)) }))
            : c === 'monstruos'
            ? cargar('indice').then((d) => ({ srd: d.e.filter((x) => x[0] === 'monstruos') }))
            : cargar(c));
        CATS.forEach((c) => datosDe(c.id).then((d) => {
            const el = $vista.querySelector(`[data-num="${c.id}"]`);
            if (!el) return;
            const srd = entradas(c.id, d).length;
            if (c.id === 'equipo') { el.textContent = `${d.srd.length} secciones`; return; }
            const fuera = c.id === 'varios' ? d.length : (d.indice || []).length + (c.id === 'clases' ? d.srd.reduce((s, x) => s + x.otras.length, 0) : 0);
            // Un solo número por categoría, sin separar por procedencia: las fichas gemelas de una
            // entrada oficial (mismo nombre en inglés) no se cuentan dos veces.
            const oficiales = new Set(entradas(c.id, d).map((x) => clavEn(x.en)));
            const total = [...privadas.values()].filter((e) => e.cat === c.id && !oficiales.has(clavEn(e.en))).length;
            const n = total ? srd + total : srd + fuera;
            el.textContent = n ? `${n.toLocaleString('es-CL')} ${n === 1 ? 'entrada' : 'entradas'}` : '';
        }).catch(() => {}));
    }

    /* -------------------------------------------------------------- conjuros */
    const NIVEL = (n) => (n === 0 ? 'Truco' : `Nivel ${n}`);
    const filtroConj = { clase: '', nivel: 'todos', escuela: '', ritual: false, conc: false, texto: '' };

    // Piezas de los filtros de las listas (conjuros, objetos, bestiario).
    const LUPA = '<svg class="wd-lupa" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/></svg>';
    const opciones = (xs, actual, todos) => `<option value="">${esc(todos)}</option>${xs.map((x) => `<option${x === actual ? ' selected' : ''}>${esc(x)}</option>`).join('')}`;
    const campoNombre = (id, valor, etiqueta, ph = 'Filtrar por nombre…') => `<label class="wd-campo">${LUPA}<span class="wd-sr">${esc(etiqueta)}</span>
        <input type="search" id="${id}" placeholder="${esc(ph)}" value="${esc(valor)}" autocomplete="off" spellcheck="false"></label>`;
    // En el móvil los filtros quedan tras «Filtros (n)»; el panel recuerda si estaba abierto.
    let panelAbierto = false;
    const botonFiltros = () => `<button type="button" class="wd-btn wd-filtros-boton" aria-expanded="${panelAbierto}" aria-controls="wd-panel">${ico('filtro')}<span>Filtros</span><span class="wd-filtros-n"></span></button>`;
    function prepararFiltros() {
        const barra = $vista.querySelector('.wd-barra');
        const boton = $vista.querySelector('.wd-filtros-boton');
        if (!barra || !boton) return;
        barra.classList.toggle('wd-abierta', panelAbierto);
        boton.addEventListener('click', () => {
            panelAbierto = !panelAbierto;
            barra.classList.toggle('wd-abierta', panelAbierto);
            boton.setAttribute('aria-expanded', String(panelAbierto));
        });
    }
    // Cuenta del botón «Filtros (n)», hecha con el estado real de los filtros.
    function contarFiltros(n) {
        const el = $vista.querySelector('.wd-filtros-n');
        if (el) el.textContent = n ? ` (${n})` : '';
    }
    const sinResultados = (texto) => `<div class="wd-vacio"><p>${esc(texto)}</p><p><button type="button" class="wd-btn" data-limpiar>Quitar filtros y ver la lista completa</button></p></div>`;
    // «Quitar filtros» desde el aviso de lista vacía: se vuelve a la lista sin salir de la sección.
    function alLimpiar(fn) {
        document.getElementById('wd-res').addEventListener('click', async (e) => {
            if (!e.target.closest('[data-limpiar]')) return;
            await fn();
            const foco = matchMedia('(max-width: 760px)').matches ? $vista.querySelector('.wd-filtros-boton') : $vista.querySelector('.wd-campo input');
            if (foco) foco.focus();
        });
    }

    async function vistaConjuros() {
        pestañas('conjuros'); titulo('Conjuros');
        // Una sola lista: los conjuros oficiales en español y los de las fichas, con los mismos filtros.
        const oficial = await cargar('conjuros');
        const lista = oficial.map((x) => ({ ...x, href: `#/conjuros/${x.id}` }))
            .concat(fichasDeLista('conjuros', oficial).map((e) => ({ ...e.meta, id: e.id, n: e.n, en: e.en, href: `#/p/conjuros/${e.id}` })))
            .sort((a, b) => a.nivel - b.nivel || orden.compare(a.n, b.n));
        const listas = [...privadas.values()].filter((e) => e.cat === 'conjuros' && !e.meta).sort((a, b) => orden.compare(a.n, b.n));
        const clases = [...new Set(lista.flatMap((s) => s.clases))].sort((a, b) => a.localeCompare(b, 'es'));
        const escuelas = [...new Set(lista.map((s) => s.escuela))].sort((a, b) => a.localeCompare(b, 'es'));
        $vista.innerHTML = `${migas([['Conjuros']])}${cabecera(CAT.conjuros)}
            <div class="wd-barra">
                ${botonFiltros()}
                <div class="wd-panel" id="wd-panel"><div class="wd-filtros">
                    ${campoNombre('wd-fq', filtroConj.texto, 'Filtrar conjuros por nombre')}
                    <label class="wd-sel"><span class="wd-etq">Clase:</span><select id="wd-fclase">${opciones(clases, filtroConj.clase, 'Todas')}</select></label>
                    <label class="wd-sel"><span class="wd-etq">Escuela:</span><select id="wd-fesc">${opciones(escuelas, filtroConj.escuela, 'Todas')}</select></label>
                    <label class="wd-check"><input type="checkbox" id="wd-frit"${filtroConj.ritual ? ' checked' : ''}> Ritual</label>
                    <label class="wd-check"><input type="checkbox" id="wd-fcon"${filtroConj.conc ? ' checked' : ''}> Concentración</label>
                </div></div>
                <div class="wd-niveles"><span class="wd-niveles-et" id="wd-niv-et">Nivel:</span>
                    <div class="wd-niveles-tabs" role="tablist" aria-labelledby="wd-niv-et">
                        <button type="button" role="tab" data-nivel="todos">Todos</button>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" role="tab" data-nivel="${n}"${n ? ` aria-label="Nivel ${n}"` : ''}>${n === 0 ? 'Trucos' : n}</button>`).join('')}
                    </div>
                </div>
            </div>
            <div id="wd-res"></div>${listaFichas('Listas de conjuros', listas, 'conjuros')}${extrasPrivadas('conjuros')}`;
        const pintar = () => {
            $vista.querySelectorAll('[data-nivel]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.nivel === filtroConj.nivel)));
            contarFiltros([filtroConj.clase, filtroConj.escuela, filtroConj.ritual, filtroConj.conc, filtroConj.texto.trim()].filter(Boolean).length);
            const t = norm(filtroConj.texto);
            const xs = lista.filter((s) => (!filtroConj.clase || s.clases.includes(filtroConj.clase))
                && (filtroConj.nivel === 'todos' || String(s.nivel) === filtroConj.nivel)
                && (!filtroConj.escuela || s.escuela === filtroConj.escuela)
                && (!filtroConj.ritual || s.ritual) && (!filtroConj.conc || s.conc)
                && (!t || norm(s.n).includes(t) || norm(s.en).includes(t)));
            const porNivel = new Map();
            xs.forEach((s) => { if (!porNivel.has(s.nivel)) porNivel.set(s.nivel, []); porNivel.get(s.nivel).push(s); });
            const nivel = filtroConj.nivel === 'todos' ? '' : filtroConj.nivel === '0' ? ' · trucos' : ` · nivel ${filtroConj.nivel}`;
            document.getElementById('wd-res').innerHTML = xs.length ? `<p class="wd-cuenta"><strong>${xs.length}</strong> ${xs.length === 1 ? 'conjuro' : 'conjuros'}${nivel}</p>${[...porNivel].map(([n, ss]) => `
                <h2 class="wd-subt">${n === 0 ? 'Trucos' : 'Nivel ' + n} <small>${ss.length}</small></h2>
                <div class="wd-tabla"><table class="wd-lista">
                    <thead><tr><th scope="col">Conjuro</th><th scope="col">Escuela</th><th scope="col">Tiempo</th><th scope="col">Alcance</th><th scope="col">Duración</th><th scope="col">Comp.</th></tr></thead>
                    <tbody>${ss.map((s) => `<tr>
                        <td><a href="${esc(s.href)}">${esc(s.n)}</a>${s.ritual ? ' <span class="wd-tag" title="Ritual">R</span>' : ''}${s.conc ? ' <span class="wd-tag" title="Concentración">C</span>' : ''}</td>
                        <td>${esc(s.escuela)}</td><td>${esc(s.tiempo)}</td><td>${esc(s.alcance)}</td><td>${esc(s.duracion)}</td><td>${esc(String(s.comp || '').split(' (')[0])}</td></tr>`).join('')}</tbody>
                </table></div>`).join('')}` : sinResultados('Ningún conjuro coincide con esos filtros.');
        };
        $vista.querySelectorAll('[data-nivel]').forEach((b) => b.addEventListener('click', () => { filtroConj.nivel = b.dataset.nivel; pintar(); }));
        document.getElementById('wd-fq').addEventListener('input', (e) => { filtroConj.texto = e.target.value; pintar(); });
        document.getElementById('wd-fclase').addEventListener('change', (e) => { filtroConj.clase = e.target.value; pintar(); });
        document.getElementById('wd-fesc').addEventListener('change', (e) => { filtroConj.escuela = e.target.value; pintar(); });
        document.getElementById('wd-frit').addEventListener('change', (e) => { filtroConj.ritual = e.target.checked; pintar(); });
        document.getElementById('wd-fcon').addEventListener('change', (e) => { filtroConj.conc = e.target.checked; pintar(); });
        prepararFiltros();
        alLimpiar(() => { Object.assign(filtroConj, { clase: '', nivel: 'todos', escuela: '', ritual: false, conc: false, texto: '' }); return vistaConjuros(); });
        pintar();
    }

    async function vistaConjuro(id) {
        pestañas('conjuros');
        const s = (await cargar('conjuros')).find((x) => x.id === id);
        if (!s) return error('No encontré ese conjuro.');
        titulo(s.n);
        const linea = `${s.nivel === 0 ? `Truco de ${s.escuela.toLowerCase()}` : `${s.escuela} de nivel ${s.nivel}`}${s.ritual ? ' (ritual)' : ''}`;
        // «V, S, M (una bolita de guano…)»: los materiales van en su propia fila, completos.
        const corte = s.comp.indexOf(' (');
        const comp = corte > 0 ? s.comp.slice(0, corte) : s.comp;
        const materiales = corte > 0 ? s.comp.slice(corte + 2).replace(/\)\s*$/, '') : '';
        const dato = (icono, t, v, clase = '') => `<div${clase ? ` class="${clase}"` : ''}><dt>${ico(icono)}${t}</dt><dd>${v}</dd></div>`;
        $vista.innerHTML = `${migas([['Conjuros', '#/conjuros'], [s.n]])}
            <article class="wd-ficha">
                ${cabFicha('conjuros', s.n, s.en, esc(linea))}
                <dl class="wd-datos">
                    ${dato('tiempo', 'Tiempo de lanzamiento', esc(s.tiempo))}
                    ${dato('alcance', 'Alcance', esc(s.alcance))}
                    ${dato('componentes', 'Componentes', esc(comp))}
                    ${dato('duracion', 'Duración', `${s.conc ? 'Concentración, ' : ''}${esc(s.conc ? s.duracion.replace(/^Hasta/, 'hasta') : s.duracion)}`)}
                    ${materiales ? dato('materiales', 'Materiales', esc(materiales), 'wd-dato-ancho') : ''}
                </dl>
                <div class="wd-texto">${seguro(s.html)}</div>
                <p class="wd-listas"><strong>Listas de conjuros:</strong> ${s.clases.map((c) => `<button type="button" class="wd-link" data-ir-clase="${esc(c)}">${esc(c)}</button>`).join(', ')}</p>
                ${enlaceGemela('conjuros', s.en)}<footer>${enlaceOriginal(s.wikidot)}</footer>
            </article>`;
        $vista.querySelectorAll('[data-ir-clase]').forEach((b) => b.addEventListener('click', () => {
            Object.assign(filtroConj, { clase: b.dataset.irClase, nivel: 'todos', escuela: '', texto: '', ritual: false, conc: false });
            location.hash = '#/conjuros';
        }));
    }

    /* -------------------------------------------------------------- clases */
    async function vistaClases() {
        pestañas('clases'); titulo('Clases');
        const d = await cargar('clases');
        // Todas las clases van juntas y en orden alfabético, con la misma tarjeta. Las que se leen
        // desde la Biblioteca del gremio (Artífice, Cazador de sangre…) abren su página de clase.
        // El Místico va bajo llave: el candado se ve siempre, también para el DM.
        const llave = d.fuera.some((c) => bajoLlave(c)) ? await estadoLlave() : null;
        const cartas = [...d.srd.map((c) => ({ c, n: c.n, subs: c.otras.filter((x) => !NO_SUBCLASE.has(x.id) && x.grupo !== 'Enlaces rápidos').length + subclasesExtra(c).length + (c.otras.some((x) => norm(x.n) === norm(c.subclase_srd)) ? 0 : 1) })),
            ...d.fuera.concat(clasesBiblioteca(d)).map((c) => ({ c, n: c.n, subs: subclasesFuera(c).length, fuera: true }))].sort((a, b) => orden.compare(a.n, b.n));
        const carta = ({ c, n, subs, fuera }) => {
                c.otras.forEach((x) => refIndice.set(`clases/${x.id}`, x));
                const conLlave = fuera && bajoLlave(c);
                const cerrada = conLlave && !boot.admin && !(llave && llave.abierta);
                const href = `#/clases/${esc(fuera ? idFuera(c) : c.id)}`;
                const pie = cerrada ? 'Bajo llave · pide permiso al DM' : `${conLlave ? (boot.admin ? 'Bajo llave · ' : 'Bajo llave · tienes permiso · ') : ''}${subs ? `${subs} subclases` : 'Clase de prestigio'}`;
                return `<a class="wd-carta${conLlave ? ' wd-carta-llave' : ''}" href="${href}">
                <span class="wd-carta-txt"><strong>${esc(n)}${conLlave ? CANDADO : ''}</strong><small>${pie}</small></span></a>`;
        };
        // Las clases bajo llave (Místico) no salen con las demás: quedan muy al fondo de la página,
        // que se oscurece al bajar hasta que aparece la cara (Cal, 28-12-2026).
        const ocultas = cartas.filter((x) => x.fuera && bajoLlave(x.c));
        $vista.innerHTML = `${migas([['Clases']])}${cabecera(CAT.clases)}
            <div class="wd-cartas wd-cartas-clase">${cartas.filter((x) => !ocultas.includes(x)).map(carta).join('')}</div>${extrasPrivadas('clases')}
            ${ocultas.length ? `<section class="wd-abismo" aria-label="Al fondo">
                <div class="wd-abismo-pozo" aria-hidden="true"></div>
                <div class="wd-abismo-final">${CARA}<p class="wd-abismo-txt">No sabes a dónde te metes</p>
                    <div class="wd-cartas wd-cartas-clase">${ocultas.map(carta).join('')}</div></div>
            </section><div class="wd-sombra" aria-hidden="true"></div>` : ''}`;
        if (ocultas.length) prepararAbismo();
    }
    // Cara enojada del fondo de Clases: grabado en tinta clara sobre la oscuridad.
    const CARA = `<svg class="wd-cara" viewBox="0 0 200 220" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <path d="M100 12C58 12 30 46 30 92c0 30 10 58 26 78 12 16 28 34 44 38 16-4 32-22 44-38 16-20 26-48 26-78 0-46-28-80-70-80Z" stroke-width="3"/>
        <path d="M44 40 22 6l34 22M156 40l22-34-34 22" stroke-width="3"/>
        <path d="M46 78c16-2 34 4 46 20M154 78c-16-2-34 4-46 20" stroke-width="7"/>
        <path d="M56 104c10-8 24-8 34 4-10 6-24 6-34-4ZM144 104c-10-8-24-8-34 4 10 6 24 6 34-4Z" fill="#b3261e" stroke-width="2.5"/>
        <path d="M100 98v34l-10 10M100 132l10 10" stroke-width="2.5"/>
        <path d="M62 170c12-14 26-20 38-20s26 6 38 20c-12-4-26-6-38-6s-26 2-38 6Z" stroke-width="3"/>
        <path d="M74 162l6 8 6-10 7 10 7-11 7 11 7-10 6 10 6-8" stroke-width="2"/>
        <path d="M40 120c4 16 10 28 18 38M160 120c-4 16-10 28-18 38M70 30c10-6 20-8 30-8s20 2 30 8M58 50l10 6M142 50l-10 6M84 62l4 6M116 62l-4 6" stroke-width="1.2"/>
        <path d="M36 96l8 4M34 108l8 3M164 96l-8 4M166 108l-8 3M80 188l4 6M100 194v8M120 188l-4 6" stroke-width="1"/></g></svg>`;
    let abismo = null; // quita el oscurecimiento al salir de Clases
    function prepararAbismo() {
        const sec = $vista.querySelector('.wd-abismo');
        const sombra = $vista.querySelector('.wd-sombra');
        const final = $vista.querySelector('.wd-abismo-final');
        if (!sec || !sombra || !final) return;
        let cuadro = 0;
        const pintar = () => {
            cuadro = 0;
            const r = sec.getBoundingClientRect();
            const p = Math.min(1, Math.max(0, (innerHeight - r.top) / (r.height || 1)));
            sombra.style.opacity = String(Math.min(0.96, p * 1.15));
            final.style.setProperty('--wd-aparece', String(Math.min(1, Math.max(0, (p - 0.55) / 0.3))));
            document.documentElement.classList.toggle('wd-en-abismo', p > 0.5);
        };
        const mover = () => { if (!cuadro) cuadro = requestAnimationFrame(pintar); };
        addEventListener('scroll', mover, { passive: true });
        addEventListener('resize', mover);
        pintar();
        abismo = () => { removeEventListener('scroll', mover); removeEventListener('resize', mover); document.documentElement.classList.remove('wd-en-abismo'); };
    }


    /* -------------------------------------------------------------- clases fuera del SRD
       Artífice, Cazador de sangre y Místico: su texto está en la Biblioteca del gremio (fichas
       «artificer», «blood-hunter», «mystic») y sus subclases, en las fichas de cada una. */
    const CANDADO = ' <svg class="wd-candado" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z"/></svg><span class="wd-sr"> (bajo llave)</span>';
    // Id de la ficha de la clase: el final de su dirección en la wiki (…/artificer → «artificer»).
    const idFuera = (c) => (/\/([a-z0-9-]+)\/?$/.exec(c.wikidot || '') || [])[1] || ancla(c.n);
    // Grupos bajo llave (igual que WD_BAJO_LLAVE de gremio-lib.php): el jugador necesita permiso del DM.
    const LLAVES = { mystic: 'mistico' };
    const bajoLlave = (c) => LLAVES[idFuera(c)] || '';
    // «Enlaces rápidos» (infusiones, maldiciones, mutágenos…) no son subclases.
    const subclasesFuera = (c) => (c.otras || []).filter((x) => x.grupo !== 'Enlaces rápidos' && !NO_SUBCLASE.has(x.id));
    // Clases que solo están en la Biblioteca del gremio, sin entrada en el índice de la wiki (Escriba
    // rúnico): una tarjeta más en Clases, con la misma plantilla que Artífice o Cazador de sangre.
    function clasesBiblioteca(d) {
        const conocidas = new Set([...d.srd.map((c) => clavEn(c.en)), ...d.fuera.map((c) => idFuera(c))]);
        return [...privadas.values()].filter((e) => e.cat === 'clases' && !String(e.grupo || '').trim() && !conocidas.has(clavEn(e.en)) && !conocidas.has(e.id)
            && !d.srd.concat(d.fuera).some((c) => (c.otras || []).some((o) => o.id === e.id)))
            .map((e) => ({ n: /unearthed arcana/i.test(e.libro || '') && !/\(UA\)/.test(e.n) ? `${e.n} (UA)` : e.n, en: e.en, otras: [], wikidot: e.url || `https://dnd5e.wikidot.com/${e.id}`, biblioteca: true }));
    }
    // Subclases que están en la biblioteca y no en el índice de la wiki (grupo = nombre de la clase).
    function subclasesExtra(c) {
        const ya = new Set((c.otras || []).map((o) => o.id));
        return [...privadas.values()].filter((e) => e.cat === 'clases' && norm(e.grupo) === norm(c.n) && !ya.has(e.id) && !NO_SUBCLASE.has(e.id))
            .sort((a, b) => orden.compare(a.n, b.n))
            .map((e) => ({ id: e.id, n: e.n, en: e.en, grupo: /\bUA\b|unearthed/i.test(`${e.n} ${e.en} ${e.libro || ''}`) ? 'Unearthed Arcana' : 'Otras' }));
    }
    let llaveCache = null;
    let llaveAbierta = false; // el jugador tiene permiso del DM (para la línea «Bajo llave»)
    function estadoLlave(forzar = false) {
        if (!boot.sesion) return Promise.resolve({ abierta: false, pedida: false });
        if (boot.admin && !forzar) return Promise.resolve({ abierta: true, pedida: false });
        if (!llaveCache || forzar) {
            llaveCache = api('llave', { grupo: 'mistico' })
                .then((r) => { llaveAbierta = Boolean(r.abierta); return r; })
                .catch(() => { llaveCache = null; return { abierta: false, pedida: false }; });
        }
        return llaveCache;
    }

    async function vistaClaseFuera(c) {
        titulo(c.n);
        const base = idFuera(c);
        const st = bajoLlave(c) ? await estadoLlave(!boot.admin) : null; // estado al día (el DM pudo responder)
        const cab = cabFicha('clases', c.n, c.en && c.en !== c.n ? c.en : '', lineaLlave(c));
        const pie = `<nav class="wd-sub-pie" aria-label="Volver"><a class="wd-btn wd-sub-volver" href="#/clases"><span aria-hidden="true">‹</span> Volver a Clases</a></nav>`;
        if (!boot.lector) {
            $vista.innerHTML = `${migas([['Clases', '#/clases'], [c.n]])}<article class="wd-ficha">${cab}
                ${avisoSesion()}${pie}</article>`;
            return;
        }
        if (st && !st.abierta) return vistaLlave(c, st, cab, pie);
        const d = await api('leer', { cat: 'clases', id: base }).catch(() => ({ entrada: null }));
        const e = d.entrada;
        // Nombre en inglés de la ficha (el índice de la wiki trae algunos cortados: «Blood»).
        const enE = e && e.en ? e.en : c.en;
        const cabE = e ? cabFicha('clases', c.n, enE && enE !== c.n ? enE : '', `${lineaLlave(c)}${lineaLlave(c) && e.libro ? ' · ' : ''}${e.libro ? `Fuente: <cite>${esc(e.libro)}</cite>` : ''}`) : cab;
        const plantilla = e && clasePlantilla(c, base, e);
        if (!plantilla) {
            // Si el texto no tiene la forma de una clase (tabla + rasgos), se lee como cualquier ficha.
            $vista.innerHTML = `${migas([['Clases', '#/clases'], [c.n]])}
                <article class="wd-ficha">${cabE}
                    ${e && e.traduccion.trim() ? `<div class="wd-texto">${formato(e.traduccion)}</div>` : '<p class="wd-vacio">Aún no hay texto de esta clase.</p>'}
                    ${e && e.original.trim() ? `<details class="wd-original"><summary>Texto original (inglés)</summary><div class="wd-texto" lang="en">${formato(e.original)}</div></details>` : ''}
                    ${subclasesFuera(c).length ? `<section class="wd-subclases" id="otras-subclases" aria-label="Subclases de ${esc(c.n)}">
                        <div class="wd-sub-elegir"><h4>Elige una subclase</h4><p class="wd-nota">Toca una para leerla; desde ella puedes volver aquí.</p>${elegirSubclase(c, null)}</div></section>` : ''}
                    <div id="wd-llaves-dm"></div><footer>${enlaceOriginal(c.wikidot)}</footer>${pie}
                </article>`;
        } else {
            const { html, rasgos } = plantilla;
            $vista.innerHTML = `${migas([['Clases', '#/clases'], [c.n]])}
                <article class="wd-ficha wd-ficha-ancha">${cabE}
                    <div class="wd-lectura">
                        <aside class="wd-lateral"><details${ANCHO.matches ? ' open' : ''}><summary>Rasgos de clase</summary>
                            <nav aria-label="Rasgos de ${esc(c.n)}">${rasgos.map((r) => `<a href="#/clases/${esc(base)}/${esc(r.id)}" data-sec="${esc(r.id)}">${esc(r.n)}</a>${r.sub ? `<a href="#/clases/${esc(base)}/otras-subclases" data-sec="otras-subclases" class="wd-lat-sub">Elegir subclase</a>` : ''}`).join('')}</nav></details></aside>
                        <div class="wd-cuerpo">
                            <div class="wd-texto">${html}</div>
                            <h2 class="wd-subt">Rasgos de clase</h2>
                            ${rasgos.map((r) => `<section class="wd-rasgo" id="${esc(r.id)}"><h3>${esc(r.n)}</h3><div class="wd-texto">${r.html}</div>${r.extra || ''}</section>`).join('')}
                            ${e.original.trim() ? `<details class="wd-original"><summary>Texto original (inglés)</summary><div class="wd-texto" lang="en">${formato(e.original)}</div></details>` : ''}
                            <div id="wd-llaves-dm"></div>
                            <footer>${enlaceOriginal(c.wikidot)}</footer>${pie}
                        </div>
                    </div>
                </article>`;
            espiarSecciones($vista);
        }
        if (bajoLlave(c) && boot.admin) await panelLlaves(document.getElementById('wd-llaves-dm'), bajoLlave(c));
    }

    /* -------------------------------------------------------------- clases de la biblioteca, plantilla común
       Artífice, Cazador de sangre, Místico y Escriba rúnico se leen como las demás clases: la tabla con
       enlaces a cada rasgo, «Rasgos de clase» con su índice lateral y la elección de subclase dentro
       del rasgo del nivel en que se elige. Los rasgos se reconocen por la tabla del texto original
       (inglés), que va en el mismo orden que el traducido. Si el texto no encaja, la ficha se lee entera. */
    const RASGO_SUBCLASE = new Set(['artificer specialist', 'blood hunter order', 'mystic order']);
    // Fichas que no son subclases («Enlaces rápidos» y rasgos con ficha propia): van en su rasgo.
    const FICHA_DE_RASGO = { 'artificer-infusions': 'infuse item', 'blood-hunter-blood-curse': 'blood maledict', 'blood-hunter-mutagens': 'blood hunter order',
        'mystic-talents': 'psionics', 'mystic-disciplines': 'psionics' };
    const NO_SUBCLASE = new Set(Object.keys(FICHA_DE_RASGO));
    // «### Título» y «## Grupo» → {pre (lo de antes del primer título), secs: [{nivel, h, cuerpo}]}
    function bloquesMd(t) {
        const pre = [], secs = [];
        let cur = null;
        String(t || '').split('\n').forEach((l) => {
            const m = /^(#{2,3})\s+(.*)$/.exec(l);
            if (m) { cur = { nivel: m[1].length, h: m[2].trim(), cuerpo: [] }; secs.push(cur); } else (cur ? cur.cuerpo : pre).push(l);
        });
        return { pre: pre.join('\n'), secs: secs.map((s) => ({ ...s, cuerpo: s.cuerpo.join('\n') })) };
    }
    // Primera tabla de un texto: [antes, filas (celdas), después].
    function tablaDe(t) {
        const ls = t.split('\n');
        const i = ls.findIndex((l) => /^\s*\|/.test(l));
        if (i < 0) return null;
        let j = i;
        while (j < ls.length && /^\s*\|/.test(ls[j])) j++;
        const filas = ls.slice(i, j).filter((f) => !/^\s*\|[\s:|-]+\|?\s*$/.test(f)).map((f) => f.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim()));
        return [ls.slice(0, i).join('\n'), filas, ls.slice(j).join('\n')];
    }
    const sinPunto = (t) => limpioNombre(t).replace(/[.:]+$/, '');
    function clasePlantilla(c, base, e) {
        const en = bloquesMd(e.original), es = bloquesMd(e.traduccion);
        const tEn = tablaDe(en.pre), tEs = tablaDe(es.pre);
        if (!tEn || !tEs || en.secs.length !== es.secs.length || !en.secs.length) return null;
        const [, filasEn] = tEn, [antesEs0, filasEs, despuesEs] = tEs;
        // La línea «Fuente: …» ya va en la cabecera: no se repite en el texto.
        const antesEs = e.libro ? antesEs0.replace(/^[ \t]*Fuente:[^\n]*\n?/m, '') : antesEs0;
        const iCab = filasEn.findIndex((f) => /^level$/i.test(f[0]));
        const col = iCab >= 0 ? filasEn[iCab].findIndex((x) => /^features?$/i.test(x)) : -1;
        if (col < 0 || filasEs.length !== filasEn.length) return null;
        const porNivel = filasEn.slice(iCab + 1).map((f) => (f[col] || '').split(/\s*,\s*/).filter((x) => x && x !== '-'));
        const deTabla = new Set(porNivel.flat().map(baseEn));
        // Secciones → texto de la clase (puntos de golpe, competencias…) y rasgos (con sus apartados).
        let html = formato(antesEs) ? formato(antesEs) : '';
        const rasgos = [];
        const usadas = new Set();
        en.secs.forEach((s, i) => {
            const t = es.secs[i];
            const b = baseEn(s.h);
            if (s.nivel === 2) {
                if (rasgos.length) { rasgos[rasgos.length - 1].html += formato(`### ${sinPunto(t.h)}\n${t.cuerpo}`); return; }
                html += (b === 'class features' ? '' : formato(`## ${sinPunto(t.h)}`)) + formato(t.cuerpo);
                return;
            }
            if (deTabla.has(b) || RASGO_SUBCLASE.has(b)) {
                let id = `r-${ancla(limpioNombre(s.h))}`;
                for (let k = 2; usadas.has(id); k++) id = `r-${ancla(limpioNombre(s.h))}-${k}`;
                usadas.add(id);
                rasgos.push({ id, en: b, n: sinPunto(t.h), html: formato(t.cuerpo), sub: RASGO_SUBCLASE.has(b) });
            } else if (rasgos.length) rasgos[rasgos.length - 1].html += formato(`### ${sinPunto(t.h)}\n${t.cuerpo}`);
            else html += formato(`## ${sinPunto(t.h)}\n${t.cuerpo}`);
        });
        if (!rasgos.length) return null;
        // Rasgo de cada nombre de la tabla: el mismo nombre o el más largo con que empieza
        // («Crimson Rite improvement» → Crimson Rite). Si se repite (Magic Item Adept…), el primero libre.
        const rasgoDe = (nombre) => {
            const b = baseEn(nombre);
            return rasgos.find((r) => r.en === b) || rasgos.filter((r) => b.startsWith(`${r.en} `)).sort((x, y) => y.en.length - x.en.length)[0] || null;
        };
        // Tabla: títulos (hasta la primera fila de nivel), sin columnas vacías, rasgos enlazados.
        const nCol = Math.max(...filasEs.map((f) => f.length));
        const vacia = (k) => filasEs.slice(iCab).every((f) => !(f[k] || '').trim() || (f[k] || '').trim() === '');
        const cols = [...Array(nCol).keys()].filter((k) => !vacia(k));
        const enlace = (r, txt) => `<a href="#/clases/${esc(base)}/${esc(r.id)}">${txt}</a>`;
        const celdaRasgos = (i) => {
            const nombresEn = porNivel[i] || [];
            const txt = (filasEs[iCab + 1 + i][col] || '').trim();
            if (!nombresEn.length) return esc(txt || '—');
            const trozos = txt.split(/\s*,\s*/).filter(Boolean);
            if (trozos.length === nombresEn.length) return trozos.map((x, k) => { const r = rasgoDe(nombresEn[k]); return r ? enlace(r, esc(x.replace(/\.$/, ''))) : esc(x.replace(/\.$/, '')); }).join(', ');
            return nombresEn.map((x) => { const r = rasgoDe(x); return r ? enlace(r, esc(r.n)) : esc(x); }).join(', ');
        };
        const grupo = iCab > 0 ? filasEs[0] : null; // «El artífice | | Espacios de conjuros por nivel…»
        let thGrupo = '';
        if (grupo && cols.slice(1).some((k) => (grupo[k] || '').trim())) {
            const celdas = [];
            cols.forEach((k, j) => { const t = j === 0 ? '' : (grupo[k] || '').trim(); if (t || !celdas.length) celdas.push({ t, n: 1 }); else celdas[celdas.length - 1].n++; });
            thGrupo = `<tr class="wd-tabla-grupo">${celdas.map((x) => `<th colspan="${x.n}">${formatoLinea(x.t)}</th>`).join('')}</tr>`;
        }
        const tabla = `<h2>El ${esc(c.n.replace(/\s*\(UA\)\s*$/, ''))}</h2><div class="wd-tabla"><table class="wd-tabla-clase"><thead>${thGrupo}
            <tr>${cols.map((k) => `<th${k === col ? ' class="wd-c-rasgos"' : ''}>${formatoLinea((filasEs[iCab][k] || '').replace(/\.$/, ''))}</th>`).join('')}</tr></thead>
            <tbody>${filasEs.slice(iCab + 1).map((f, i) => `<tr>${cols.map((k) => (k === col ? `<td class="wd-c-rasgos">${celdaRasgos(i)}</td>` : `<td>${formatoLinea(f[k] || '')}</td>`)).join('')}</tr>`).join('')}</tbody></table></div>`;
        html += tabla + formato(despuesEs);
        // Subclases dentro del rasgo que las elige; las fichas de rasgo («Infusiones»…), en el suyo.
        const sub = rasgos.find((r) => r.sub);
        const nivelSub = sub ? porNivel.findIndex((xs) => xs.some((x) => rasgoDe(x) === sub)) + 1 : 0;
        Object.entries(FICHA_DE_RASGO).forEach(([id, rasgoEn]) => {
            const r = rasgos.find((x) => x.en === rasgoEn);
            const f = r && fichaDe('clases', id);
            if (f) r.extra = `${r.extra || ''}<p class="wd-relacionada"><a href="#/p/clases/${esc(f.id)}">${esc(f.n)}</a> <small>· ficha completa</small></p>`;
        });
        if (sub) {
            sub.extra = `${sub.extra || ''}<section class="wd-subclases" aria-label="Subclases de ${esc(c.n)}">
                <p class="wd-subclases-etq">${nivelSub ? `Subclases · se elige en el nivel ${nivelSub}` : 'Subclases'}</p>
                <div class="wd-sub-elegir" id="otras-subclases"><h4>Elige una subclase</h4>
                <p class="wd-nota">Toca una para leerla; desde ella puedes volver aquí.</p>${elegirSubclase(c, null)}</div></section>`;
        } else if (subclasesFuera(c).length) {
            const ult = rasgos[rasgos.length - 1];
            ult.extra = `${ult.extra || ''}<section class="wd-subclases" id="otras-subclases" aria-label="Subclases de ${esc(c.n)}"><div class="wd-sub-elegir"><h4>Elige una subclase</h4>${elegirSubclase(c, null)}</div></section>`;
        }
        return { html, rasgos };
    }
    // Una celda o título de tabla con el formato de línea (negrita, dados), sin párrafo.
    const formatoLinea = (t) => formato(t).replace(/^<p>([\s\S]*)<\/p>$/, '$1');
    // Línea de la cabecera de una clase bajo llave: el candado siempre se ve; dice quién puede leerla.
    function lineaLlave(c) {
        if (!bajoLlave(c)) return '';
        if (boot.admin) return `${CANDADO} Bajo llave · los jugadores necesitan tu permiso`;
        return `${CANDADO} Bajo llave${llaveAbierta ? ' · tienes permiso del DM' : ''}`;
    }

    // Página de una clase bajo llave para un jugador sin permiso: pedirlo al DM.
    function vistaLlave(c, st, cab, pie) {
        $vista.innerHTML = `${migas([['Clases', '#/clases'], [c.n]])}
            <article class="wd-ficha wd-llave">${cab}
                <div class="wd-llave-caja">${CANDADO}
                    <p><strong>Esta clase está bajo llave.</strong> Para leerla necesitas el permiso del DM.</p>
                    <p id="wd-llave-estado">${st.pedida ? 'Ya pediste permiso. Cuando el DM lo apruebe, podrás abrirla aquí.'
                        : st.rechazada ? `El DM rechazó tu solicitud del ${esc(String(st.rechazada).slice(0, 10).split('-').reverse().join('-'))}. Puedes volver a pedirlo.` : ''}</p>
                    ${!boot.sesion ? avisoSesion('Para pedir permiso, inicia sesión con tu cuenta de Bonfyr.') : st.pedida ? '' : '<button type="button" class="wd-btn" id="wd-llave-pedir">Pedir permiso al DM</button>'}
                </div>${pie}
            </article>`;
        const b = document.getElementById('wd-llave-pedir');
        if (b) b.addEventListener('click', async () => {
            b.disabled = true;
            try {
                const r = await api('pedir-llave', { grupo: bajoLlave(c) });
                llaveCache = Promise.resolve(r);
                if (r.abierta) { await cargarPrivadas(true); return router(); }
                b.remove();
                document.getElementById('wd-llave-estado').textContent = 'Listo: el DM verá tu solicitud. Cuando la apruebe, podrás abrir esta clase aquí.';
            } catch (err) { b.disabled = false; aviso(esc(err.message)); }
        });
    }

    // Panel del DM: solicitudes de acceso a una sección bajo llave y cuentas que ya lo tienen.
    async function panelLlaves(caja, grupo) {
        if (!caja) return;
        const pintar = (d) => {
            const fecha = (f) => esc(String(f || '').slice(0, 10));
            const fila = (x, botones) => `<li><span><strong>${esc(x.n || `Cuenta ${x.id}`)}</strong> <small>${fecha(x.fecha)}</small></span><span class="wd-llave-btns">${botones(x)}</span></li>`;
            caja.innerHTML = `<section class="wd-llaves-dm" aria-label="Permisos de lectura"><h3>${CANDADO} Permisos de lectura (solo DM)</h3>
                <h4>Solicitudes pendientes</h4>${d.solicitudes.length ? `<ul>${d.solicitudes.map((x) => fila(x, (y) => `<button type="button" class="wd-btn" data-llave="permitir" data-cuenta="${y.id}">Permitir</button><button type="button" class="wd-btn wd-btn-peligro" data-llave="rechazar" data-cuenta="${y.id}">Rechazar</button>`)).join('')}</ul>` : '<p class="wd-nota">No hay solicitudes.</p>'}
                <h4>Con permiso</h4>${d.permitidos.length ? `<ul>${d.permitidos.map((x) => fila(x, (y) => `<button type="button" class="wd-btn wd-btn-peligro" data-llave="quitar" data-cuenta="${y.id}">Quitar permiso</button>`)).join('')}</ul>` : '<p class="wd-nota">Nadie tiene permiso todavía.</p>'}
            </section>`;
            caja.querySelectorAll('[data-llave]').forEach((b) => b.addEventListener('click', async () => {
                b.disabled = true;
                try { pintar(await api('llave-resolver', { grupo, cuenta: Number(b.dataset.cuenta), modo: b.dataset.llave })); }
                catch (err) { b.disabled = false; aviso(esc(err.message)); }
            }));
        };
        try { pintar(await api('llave', { grupo })); } catch (err) { caja.innerHTML = `<p class="wd-error">${esc(err.message)}</p>`; }
    }

    // Índice lateral de lectura (clases): marca el rasgo que se está leyendo, es decir, el último
    // cuyo título ya pasó la línea de lectura (al final de la página, el último a la vista). Tras un
    // enlace directo manda el rasgo pedido hasta que el lector se mueva por su cuenta.
    let espia = null;
    function espiarSecciones(raiz) {
        if (espia) { espia.parar(); espia = null; }
        const enlaces = [...raiz.querySelectorAll('.wd-lateral a[data-sec]')];
        const secciones = enlaces.map((a) => document.getElementById(a.dataset.sec));
        if (!enlaces.length || secciones.some((s) => !s)) return;
        const LINEA = 120;
        let cuadro = 0;
        let pedido = '';
        const marcar = () => {
            cuadro = 0;
            let i = pedido ? enlaces.findIndex((a) => a.dataset.sec === pedido) : -1;
            if (i < 0) {
                const alFinal = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
                secciones.forEach((s, k) => { if (s.getBoundingClientRect().top <= (alFinal ? window.innerHeight - LINEA : LINEA)) i = k; });
            }
            enlaces.forEach((a, k) => { if (k === i) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
        };
        const alMover = () => { if (!cuadro) cuadro = requestAnimationFrame(marcar); };
        const soltar = () => { if (pedido) { pedido = ''; alMover(); } };
        const MANUAL = ['wheel', 'pointerdown', 'keydown']; // el lector se mueve por su cuenta
        window.addEventListener('scroll', alMover, { passive: true });
        window.addEventListener('resize', alMover);
        MANUAL.forEach((t) => window.addEventListener(t, soltar, { passive: true }));
        espia = {
            pedir(id) { pedido = id; alMover(); },
            parar() {
                window.removeEventListener('scroll', alMover);
                window.removeEventListener('resize', alMover);
                MANUAL.forEach((t) => window.removeEventListener(t, soltar));
                cancelAnimationFrame(cuadro);
            },
        };
        alMover();
    }
    // En pantallas anchas el índice lateral va abierto; en el móvil se pliega antes del texto.
    const ANCHO = matchMedia('(min-width: 900px)');
    ANCHO.addEventListener('change', () => { $vista.querySelectorAll('.wd-lateral details').forEach((d) => { d.open = ANCHO.matches; }); });

    async function vistaClase(id, marca = '', extra = '') {
        pestañas('clases');
        const todas = await cargar('clases');
        const c = todas.srd.find((x) => x.id === id);
        if (!c) {
            const f = todas.fuera.concat(clasesBiblioteca(todas)).find((x) => idFuera(x) === id);
            return f ? vistaClaseFuera(f) : error('No encontré esa clase.');
        }
        titulo(c.n);
        $vista.innerHTML = `${migas([['Clases', '#/clases'], [c.n]])}
            <article class="wd-ficha wd-ficha-ancha">
                ${cabFicha('clases', c.n, c.en)}
                <div class="${c.rasgos.length ? 'wd-lectura' : 'wd-cuerpo'}">
                    ${c.rasgos.length ? `<aside class="wd-lateral"><details${ANCHO.matches ? ' open' : ''}><summary>Rasgos de clase</summary>
                        <nav aria-label="Rasgos de ${esc(c.n)}">${c.rasgos.map((r) => `<a href="#/clases/${esc(c.id)}/${esc(r.id)}" data-sec="${esc(r.id)}">${esc(r.n)}</a>`).join('')}</nav></details></aside>` : ''}
                    <div class="wd-cuerpo">
                        <div class="wd-texto">${seguro(c.html)}</div>
                        ${c.rasgos.length ? `<h2 class="wd-subt">Rasgos de clase</h2>${c.rasgos.map((r) => `<section class="wd-rasgo" id="${esc(r.id)}"><h3>${esc(r.n)}</h3><div class="wd-texto">${seguro(r.html)}</div></section>`).join('')}` : ''}
                        ${indice(c.otras, `Subclases de ${c.n}`, new Set(), 'clases')}
                        ${enlaceGemela('clases', c.en)}<footer>${enlaceOriginal(c.wikidot)}</footer>
                    </div>
                </div>
            </article>`;
        anclarTitulos($vista); // anclas en el orden de siempre (el mismo de herramientas/indice.py)
        const sub = subclasesEnSuNivel(c);
        // La subclase del SRD (y sus rasgos) se lee en su propia página, igual que las demás.
        if (sub && ((marca === 'sub' && (extra === 'srd' || extra === sub.srdId)) || sub.ids.has(marca))) return vistaSubclaseSrd(c, sub);
        await completarClase(c);
        espiarSecciones($vista);
    }

    /* -------------------------------------------------------------- clases: lo que falta del SRD
       La ficha de cada clase en la Biblioteca del gremio (warlock, fighter…) trae lo que el SRD no
       tiene: los rasgos opcionales, más estilos de combate, metamagias, pactos e invocaciones. Se
       leen por sus títulos en inglés (el texto original y el traducido van en el mismo orden). */
    // «### Título» → [{h, cuerpo, grupo}] («## Grupo» separa, p. ej., «Unearthed Arcana»).
    function seccionesMd(t) {
        const out = [];
        let cur = null, grupo = '';
        String(t || '').split('\n').forEach((l) => {
            let m;
            if ((m = /^###\s+(.*)$/.exec(l))) { cur = { h: m[1].trim(), l: [], grupo }; out.push(cur); }
            else if ((m = /^##\s+(.*)$/.exec(l))) { grupo = m[1].trim(); cur = null; }
            else if (cur) cur.l.push(l);
        });
        return out.map((x) => ({ h: x.h, grupo: x.grupo, cuerpo: x.l.join('\n') }));
    }
    // Lista «- **Nombre.** texto» con sus subpuntos sangrados → [{nombre, cuerpo}].
    function opcionesMd(cuerpo) {
        const out = [];
        String(cuerpo || '').split('\n').forEach((l) => {
            const m = /^- \*\*(.+?)\*\*\s*(.*)$/.exec(l);
            if (m) out.push({ nombre: m[1].trim(), l: m[2].trim() ? [m[2].trim()] : [] });
            else if (out.length && /^\s+[-*]\s+/.test(l)) out[out.length - 1].l.push(l.replace(/^\s+[-*]\s+/, '- '));
            else if (out.length && l.trim()) out[out.length - 1].l.push(l.trim());
        });
        return out.map((x) => ({ nombre: x.nombre, cuerpo: x.l.join('\n') }));
    }
    // Pares [inglés, español] de dos listas que van en el mismo orden (si no encajan, nada).
    const emparejar = (a, b) => (a.length && a.length === b.length ? a.map((x, i) => [x, b[i]]) : []);
    // Nombre sin el punto final ni «(opcional)»; base en inglés para comparar con el SRD.
    const limpioNombre = (t) => String(t || '').replace(/\s*\((?:opcional|optional)\)\s*/ig, ' ').replace(/[.\s]+$/, '').trim();
    const baseEn = (t) => norm(limpioNombre(t).replace(/\s*\([^)]*\)\s*/g, ' ')).replace(/[^a-z]+/g, ' ').trim();
    const fuenteDe = (t) => (/\(([^)]+)\)\s*\.?\s*$/.exec(limpioNombre(t)) || [])[1] || '';
    // Lo que el SRD ya trae (en inglés): esas opciones no se repiten.
    const SRD_OPCIONES = {
        'fighting style': ['archery', 'defense', 'dueling', 'great weapon fighting', 'protection', 'two weapon fighting'],
        metamagic: ['careful spell', 'distant spell', 'empowered spell', 'extended spell', 'heightened spell', 'quickened spell', 'subtle spell', 'twinned spell'],
        'pact boon': ['pact of the blade', 'pact of the chain', 'pact of the tome'],
    };
    // Nombre oficial del SRD en español de cada opción del SRD (título de su descripción).
    const NOMBRE_SRD = {
        archery: 'Tiro con Arco', defense: 'Defensa', dueling: 'Duelo', 'great weapon fighting': 'Combate con Armas a Dos Manos',
        protection: 'Protección', 'two weapon fighting': 'Combate con Dos Armas',
        'careful spell': 'Conjuro Cuidadoso', 'distant spell': 'Conjuro Distante', 'empowered spell': 'Conjuro Potenciado',
        'extended spell': 'Conjuro Extendido', 'heightened spell': 'Conjuro Intensificado', 'quickened spell': 'Conjuro Acelerado',
        'subtle spell': 'Conjuro Sutil', 'twinned spell': 'Conjuro Gemelo',
        'pact of the blade': 'Pacto del Filo', 'pact of the chain': 'Pacto de la Cadena', 'pact of the tome': 'Pacto del Grimorio',
    };
    // Rasgo del SRD donde se añaden las opciones de cada lista de la biblioteca.
    const RASGO_DE = { 'fighting style': 'estilo de combate', metamagic: 'metamagia', 'pact boon': 'beneficio del pacto' };
    const fichaClase = new Map();
    function leerFicha(id) {
        if (!fichaClase.has(id)) fichaClase.set(id, api('leer', { cat: 'clases', id }).then((d) => d.entrada).catch(() => null));
        return fichaClase.get(id);
    }
    function bloqueOpciones(titulo, items, nota = '') {
        return `<div class="wd-mas-opciones"><h4>${esc(titulo)}</h4>${nota ? `<p class="wd-nota">${esc(nota)}</p>` : ''}
            ${items.map(([en, es]) => {
                const n = NOMBRE_SRD[baseEn(en.nombre || en.h)] || limpioNombre(es.nombre || es.h).replace(/\s*\([^)]*\)$/, ''); // la fuente va en su etiqueta
                const f = fuenteDe(en.nombre || en.h);
                const ua = /\bUA\b/.test(f);
                return `<section class="wd-opcion"><h5>${esc(n)}${ua ? ' <span class="wd-tag">UA</span>' : f && !/^PHB$/i.test(f) ? ` <span class="wd-tag">${esc(f)}</span>` : ''}
                    <small lang="en">${esc(limpioNombre(en.nombre || en.h).replace(/\s*\([^)]*\)$/, ''))}</small></h5><div class="wd-texto">${formato(es.cuerpo)}</div></section>`;
            }).join('')}</div>`;
    }

    async function completarClase(c) {
        const cuerpo = $vista.querySelector('.wd-cuerpo > .wd-texto')?.parentElement;
        if (!cuerpo) return;
        const seccion = (n) => [...cuerpo.querySelectorAll(':scope > .wd-rasgo')].find((r) => norm(r.querySelector('h3')?.textContent) === n);
        // Estilo de combate: solo las opciones de esta clase (el SRD trae las de las tres).
        const estilo = seccion('estilo de combate');
        if (estilo) {
            const propias = [...estilo.querySelectorAll('.wd-texto > h3')];
            const mia = propias.find((h) => norm(h.textContent) === norm(`Opciones de ${c.n}`));
            if (mia) propias.forEach((h) => {
                if (h === mia) { h.remove(); return; }
                for (let n = h.nextElementSibling; n && n.tagName !== 'H3';) { const sig = n.nextElementSibling; n.remove(); n = sig; }
                h.remove();
            });
        }
        if (c.id === 'monje') monjeComo2024(cuerpo, seccion('artes marciales'));
        if (!boot.lector) return;
        const e = await leerFicha(norm(c.en).replace(/[^a-z]+/g, '-'));
        if (!e) return;
        const pares = emparejar(seccionesMd(e.original), seccionesMd(e.traduccion));
        // Opciones que faltan en los rasgos del SRD (estilos, metamagia, pactos).
        pares.forEach(([en, es]) => {
            const clave = Object.keys(SRD_OPCIONES).find((k) => baseEn(en.h) === k);
            const rasgo = clave && seccion(RASGO_DE[clave]);
            if (!rasgo) return;
            // Todas las opciones con su descripción completa: primero las del SRD (con su nombre
            // oficial), en el orden del SRD, y después las de otros libros y de Unearthed Arcana.
            const todas = emparejar(opcionesMd(en.cuerpo), opcionesMd(es.cuerpo));
            if (!todas.length) return;
            const deSrd = SRD_OPCIONES[clave].map((k) => todas.find(([x]) => baseEn(x.nombre) === k)).filter(Boolean);
            const extra = todas.filter((p) => !deSrd.includes(p));
            // Los nombres sueltos del SRD («Pacto del Filo»…) dejan su lugar a las descripciones.
            const sueltos = [...rasgo.querySelectorAll('.wd-texto > p')].filter((q) => q.children.length === 1 && q.firstElementChild.tagName === 'EM'
                && q.textContent.trim() === q.firstElementChild.textContent.trim() && Object.values(NOMBRE_SRD).some((n) => norm(n) === norm(q.textContent.trim())));
            const ancla0 = sueltos[0];
            const html = `${deSrd.length ? bloqueOpciones('Opciones', deSrd) : ''}${extra.length ? bloqueOpciones('Más opciones', extra) : ''}`;
            if (ancla0) { ancla0.insertAdjacentHTML('beforebegin', html); sueltos.forEach((q) => q.remove()); }
            else rasgo.insertAdjacentHTML('beforeend', html);
        });
        // Brujo: todas las invocaciones sobrenaturales, desde su ficha de la biblioteca.
        const inv = c.id === 'brujo' && seccion('invocaciones sobrenaturales');
        if (inv) {
            const f = await leerFicha('warlock-eldritch-invocations');
            const todas = f ? emparejar(seccionesMd(f.original), seccionesMd(f.traduccion)) : [];
            if (todas.length) {
                const grupos = new Map();
                todas.forEach((p) => { const g = p[0].grupo || 'Publicadas'; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(p); });
                inv.insertAdjacentHTML('beforeend', `<div class="wd-mas-opciones wd-invocaciones" id="todas-las-invocaciones"><h4>Todas las invocaciones <small>${todas.length}</small></h4>
                    <p class="wd-nota">Toca una para leerla.</p>
                    ${[...grupos].map(([g, xs]) => `<h5 class="wd-inv-grupo">${esc(g)}</h5><div class="wd-inv-lista">${xs.map(([en, es]) => `<details class="wd-inv"><summary><strong>${esc(limpioNombre(es.h))}</strong> <small lang="en">${esc(en.h)}</small>${g !== 'Publicadas' ? ' <span class="wd-tag">UA</span>' : ''}</summary><div class="wd-texto">${formato(es.cuerpo)}</div></details>`).join('')}</div>`).join('')}
                    <p><a href="#/p/clases/warlock-eldritch-invocations">Abrir la ficha completa de las invocaciones ›</a></p></div>`);
            }
        }
        // Rasgos opcionales (Tasha y otros): al final de los rasgos y en el índice lateral.
        const opc = pares.filter(([en]) => /\(optional\)/i.test(en.h));
        if (!opc.length) return;
        const ult = [...cuerpo.querySelectorAll(':scope > .wd-rasgo')].pop();
        const html = `<h2 class="wd-subt" id="rasgos-opcionales">Rasgos opcionales</h2>
            <p class="wd-nota">Rasgos de clase opcionales de otros libros.</p>
            ${opc.map(([en, es]) => `<section class="wd-rasgo wd-rasgo-opc" id="opc-${esc(ancla(limpioNombre(en.h)))}"><h3>${esc(limpioNombre(es.h))} ${OPCIONAL}</h3>
                <p class="wd-en" lang="en">${esc(limpioNombre(en.h))}</p><div class="wd-texto">${formato(es.cuerpo)}</div></section>`).join('')}`;
        if (ult) ult.insertAdjacentHTML('afterend', html); else return;
        const nav = $vista.querySelector('.wd-lateral nav');
        if (nav) nav.insertAdjacentHTML('beforeend', `<span class="wd-lat-sep">Opcionales</span>${opc.map(([en, es]) => `<a href="#/clases/${esc(c.id)}/opc-${esc(ancla(limpioNombre(en.h)))}" data-sec="opc-${esc(ancla(limpioNombre(en.h)))}">${esc(limpioNombre(es.h))}</a>`).join('')}`);
    }

    // Regla de la casa: el monje usa el dado de Artes Marciales de 2024 (1d6 desde el nivel 1).
    const DADO_MONJE = (nivel) => (nivel >= 17 ? '1d12' : nivel >= 11 ? '1d10' : nivel >= 5 ? '1d8' : '1d6');
    function monjeComo2024(cuerpo, artes) {
        const tabla = [...cuerpo.querySelectorAll('.wd-texto table')].find((t) => [...(t.rows[0]?.cells || [])].some((td) => norm(td.textContent).trim() === 'artes marciales'));
        if (tabla) {
            const col = [...tabla.rows[0].cells].findIndex((td) => norm(td.textContent).trim() === 'artes marciales');
            [...(tabla.tBodies[0]?.rows || [])].forEach((tr, i) => { if (tr.cells[col]) tr.cells[col].textContent = DADO_MONJE(i + 1); });
        }
        if (!artes) return;
        const paso = document.createTreeWalker(artes, NodeFilter.SHOW_TEXT);
        while (paso.nextNode()) if (paso.currentNode.nodeValue.includes('1d4')) paso.currentNode.nodeValue = paso.currentNode.nodeValue.replace(/1d4/g, '1d6');
        artes.querySelectorAll('[data-tirada="1d4"]').forEach((d) => d.setAttribute('data-tirada', '1d6'));
        artes.querySelector('.wd-texto')?.insertAdjacentHTML('beforeend', '<p class="wd-casa"><strong>Regla de la casa:</strong> el dado de Artes Marciales es el de las reglas de 2024: 1d6 desde el nivel 1, 1d8 desde el 5, 1d10 desde el 11 y 1d12 desde el 17.</p>');
    }

    // Notas que el SRD trae de Foundry (la hoja de personaje de Foundry VTT): todas con el mismo estilo.
    function notasFoundry(raiz) {
        raiz.querySelectorAll('.wd-texto p').forEach((p) => {
            const t = p.textContent.replace(/\s+/g, ' ').trim();
            if (!/^\**\s*Nota de Foundry\b/i.test(t) && !/^Puedes arrastrar tus? elecci/i.test(t)) return;
            p.className = 'wd-foundry';
            p.textContent = t.replace(/^\**\s*/, '');
        });
    }

    // Nombre corto de una subclase: sin el prefijo «Pícaro: » que traen las fichas de la biblioteca.
    const sinClase = (n) => String(n || '').replace(/^[^:]{2,30}:\s+/, '');
    // Tarjetas para elegir subclase, todas iguales (la del SRD es una más, al comienzo de su grupo).
    // c = clase (del SRD o de fuera), srd = {id, n} o null, actual = id de la subclase abierta.
    function elegirSubclase(c, srd, actual = '') {
        // La del SRD también figura en la wiki (Ladrón = Thief): se muestra una sola vez (solo la
        // primera coincidencia; «Cazador (UA)» se llama igual y es otra subclase).
        const nombresSrd = srd ? new Set([srd.n, srd.alt, c.subclase_srd].filter(Boolean).map(norm)) : new Set();
        const esSrd = (x) => nombresSrd.has(norm(sinClase(x.n))) || nombresSrd.has(norm(sinClase(privadas.get(`clases/${x.id}`)?.n || '')));
        const otras = (c.otras || []).filter((x) => !NO_SUBCLASE.has(x.id)).concat(subclasesExtra(c));
        const gemela = srd ? otras.find(esSrd) : null;
        // La del SRD ocupa el lugar de su gemela en la lista de la wiki: ninguna se destaca.
        const deSrd = srd ? { srd: true, id: srd.id, n: srd.n, en: gemela?.en || '', grupo: gemela?.grupo || 'Publicadas' } : null;
        const lista = gemela ? otras.map((x) => (x === gemela ? deSrd : x)) : [...(deSrd ? [deSrd] : []), ...otras];
        const grupos = new Map();
        lista.forEach((x) => { const g = x.grupo || 'Otras'; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(x); });
        const carta = (x) => {
            if (x.id) refIndice.set(`clases/${x.id}`, x);
            const p = privadas.get(`clases/${x.id}`);
            const n = sinClase(p ? p.n : x.n);
            const en = sinClase(x.en);
            const cur = x.id === actual || (x.srd && gemela && gemela.id === actual) ? ' aria-current="page"' : '';
            const pie = en && norm(en) !== norm(n) ? `<small lang="en">${esc(en)}</small>` : '';
            if (x.srd) return `<li><a class="wd-sub-carta" href="#/clases/${esc(c.id)}/sub/srd"${cur}><strong>${esc(n)}</strong>${pie}</a></li>`;
            if (!x.id) return `<li><span class="wd-sub-carta"><strong>${esc(n)}</strong>${pie}</span></li>`;
            return `<li><a class="wd-sub-carta" href="${esc(fichaLocal('clases', x.id))}"${cur}><strong>${esc(n)}</strong>${pie}</a></li>`;
        };
        return [...grupos].map(([g, xs]) => `<div class="wd-sub-grupo"><h4>${esc(g)}</h4><ul class="wd-sub-grid">${xs.map(carta).join('')}</ul></div>`).join('');
    }

    // Página propia de la subclase del SRD: su texto y sus rasgos, con el camino de vuelta a la clase.
    function vistaSubclaseSrd(c, sub) {
        titulo(`${sub.srdTxt} · ${c.n}`);
        const art = document.createElement('article');
        art.className = 'wd-ficha';
        art.innerHTML = `${cabFicha('clases', sub.srdTxt, '', `Subclase de ${esc(c.n)}${sub.tipoTxt ? ` · ${esc(sub.tipoTxt)}` : ''}`)}<div class="wd-texto"></div>`;
        art.querySelector('.wd-texto').append(sub.nodos);
        art.append(...sub.rasgos);
        const gem = (c.otras || []).find((x) => [sub.srdTxt, sub.srdAlt, c.subclase_srd].some((n) => n && norm(sinClase(x.n)) === norm(n)));
        if (gem) art.insertAdjacentHTML('beforeend', enlaceGemela('clases', '', gem.id));
        art.insertAdjacentHTML('beforeend', pieSubclase(c, { id: sub.srdId, n: sub.srdTxt, alt: sub.srdAlt }, sub.srdId, sub.volver));
        $vista.innerHTML = migas([['Clases', '#/clases'], [c.n, sub.volver], [sub.srdTxt]]);
        $vista.append(art);
        if (sub.srdId) art.id = sub.srdId; // la ancla antigua del título sigue llegando aquí
    }
    // Pie de una subclase: volver a la clase y las demás subclases para saltar entre ellas.
    function pieSubclase(c, srd, actual, volver) {
        return `<nav class="wd-sub-pie" aria-label="Subclases de ${esc(c.n)}">
            <a class="wd-btn wd-sub-volver" href="${esc(volver)}"><span aria-hidden="true">‹</span> Volver a ${esc(c.n)}</a>
            <h3>Otras subclases de ${esc(c.n)}</h3>${elegirSubclase(c, srd, actual)}</nav>`;
    }

    // Subclases en su nivel. El texto de cada clase termina con dos títulos h2, el tipo de subclase
    // («Tradiciónes Arcanas») y la subclase del SRD («Escuela de Evocación»), y los rasgos de esa
    // subclase van al final de la lista. Todo eso, con el índice de las demás subclases de la wiki, se
    // lleva dentro del rasgo del nivel en que se elige («Tradición Arcana», nivel 2). Las anclas no
    // cambian. Si los datos no encajan, la página queda como antes (las subclases al final).
    const singular = (t) => ancla(t).split('-').map((w) => w.replace(/([^aeiou])es$/, '$1').replace(/s$/, '')).join(' ');
    // Baja de nivel los títulos (h2 → h4…) sin tocar su id ni su contenido.
    function renivelar(raiz, salto) {
        [...raiz.querySelectorAll('h2, h3, h4, h5')].forEach((h) => {
            const n = document.createElement(`h${Math.min(6, Number(h.tagName[1]) + salto)}`);
            [...h.attributes].forEach((a) => n.setAttribute(a.name, a.value));
            n.append(...h.childNodes);
            h.replaceWith(n);
        });
    }
    function subclasesEnSuNivel(c) {
        const texto = $vista.querySelector('.wd-cuerpo > .wd-texto');
        const h2 = texto ? [...texto.children].filter((e) => e.tagName === 'H2') : [];
        if (h2.length < 2) return false;
        const [tipo, srd] = h2.slice(-2);
        const srdId = srd.id, srdTxt = srd.textContent.trim(), tipoTxt = tipo.textContent.trim(); // renivelar() cambia el elemento
        const srdNombre = c.subclase_srd || srdTxt;
        const elec = c.rasgos.find((r) => singular(r.n) === singular(tipo.textContent));
        const secElec = elec && document.getElementById(elec.id);
        if (!secElec || !secElec.classList.contains('wd-rasgo')) return false;
        // Partes del texto: lo de la clase, el tipo de subclase y la subclase del SRD.
        const partes = [[], [], []];
        let k = 0;
        [...texto.childNodes].forEach((n) => { if (n === tipo) k = 1; else if (n === srd) k = 2; partes[k].push(n); });
        const base = `#/clases/${c.id}/`;
        const enlazados = (nodos) => new Set(nodos.flatMap((n) => (n.nodeType === 1 ? [...n.querySelectorAll(`a[href^="${base}"]`)] : []))
            .map((a) => a.getAttribute('href').slice(base.length)));
        // Rasgos de la subclase: los que se enlazan desde su texto y no desde la tabla de la clase.
        const deClase = enlazados(partes[0]);
        const deSub = enlazados([...partes[1], ...partes[2]]);
        const rasgosSub = c.rasgos.filter((r) => r.id !== elec.id && deSub.has(r.id) && !deClase.has(r.id))
            .map((r) => document.getElementById(r.id)).filter((s) => s && s.classList.contains('wd-rasgo'));
        // Nivel en que se elige: la fila de la tabla que enlaza el rasgo (o «nivel N» en su texto).
        const fila = texto.querySelector(`a[href="${base}${elec.id}"]`)?.closest('tr');
        const nivel = parseInt(fila?.cells[0]?.textContent, 10) || parseInt((/nivel (\d+)/i.exec(secElec.textContent) || [])[1], 10);
        const panel = document.createElement('section');
        panel.className = 'wd-subclases';
        panel.setAttribute('aria-label', `Subclases de ${c.n}`);
        panel.innerHTML = `<p class="wd-subclases-etq">${nivel ? `Subclases · se elige en el nivel ${nivel}` : 'Subclases'}</p>
            <div class="wd-texto"></div>
            <div class="wd-sub-elegir" id="otras-subclases"><h4>Elige una subclase</h4>
                <p class="wd-nota">Toca una para leerla; desde ella puedes volver aquí.${boot.lector ? '' : ' Inicia sesión para leer las de la biblioteca.'}</p>
                ${elegirSubclase(c, srdId ? { id: srdId, n: srdNombre, alt: srdTxt } : null)}</div>`;
        panel.querySelector('.wd-texto').append(...partes[1]);
        renivelar(panel.querySelector('.wd-texto'), 2);
        // La subclase del SRD sale de la página de la clase: se abre en la suya (vistaSubclaseSrd).
        const nodos = document.createDocumentFragment();
        partes[2].forEach((n) => { if (n !== srd) nodos.append(n); });
        srd.remove(); // su título no queda suelto al final de la clase (la ancla vive en su página)
        // Brujo: «Tu Beneficio del Pacto» describe los pactos con el Infernal: va con su subclase.
        const tuPacto = texto.querySelector('#h-tu-beneficio-del-pacto');
        if (tuPacto && tuPacto.parentNode === texto) {
            const mover = [tuPacto];
            for (let n = tuPacto.nextElementSibling; n && !/^(H2|H3|HR)$/.test(n.tagName); n = n.nextElementSibling) mover.push(n);
            if (norm(mover.map((n) => n.textContent).join(' ')).includes(norm(srdNombre).replace(/^(el|la|los|las) /, ''))) {
                const hr = tuPacto.previousElementSibling;
                if (hr && hr.tagName === 'HR') hr.remove();
                nodos.append(...mover);
            }
        }
        rasgosSub.forEach((r) => r.remove());
        const ids = new Set([srdId, ...[...nodos.querySelectorAll('[id]')].map((e) => e.id),
            ...rasgosSub.flatMap((r) => [r.id, ...[...r.querySelectorAll('[id]')].map((e) => e.id)])].filter(Boolean));
        $vista.querySelector('.wd-cuerpo > .wd-indice')?.remove();
        secElec.append(panel);
        // Índice lateral: los rasgos de la clase y, dentro del que la elige, el acceso a las subclases.
        const nav = $vista.querySelector('.wd-lateral nav');
        if (nav) {
            const nombre = new Map(c.rasgos.map((r) => [r.id, r.n]));
            const enlace = (sec, txt, sub = false) => `<a href="${base}${esc(sec)}" data-sec="${esc(sec)}"${sub ? ' class="wd-lat-sub"' : ''}>${esc(txt)}</a>`;
            nav.innerHTML = [...$vista.querySelectorAll('.wd-cuerpo > .wd-rasgo')]
                .map((s) => enlace(s.id, nombre.get(s.id) || s.querySelector('h3')?.textContent || '') + (s === secElec ? enlace('otras-subclases', 'Elegir subclase', true) : '')).join('');
        }
        return { srdId, srdTxt: srdNombre, srdAlt: srdTxt, tipoTxt, nodos, rasgos: rasgosSub, ids, volver: `${base}otras-subclases` };
    }

    /* -------------------------------------------------------------- razas y linajes
       Cada raza tiene una sola página (#/razas/<id>): descripción general, rasgos raciales, sus
       subrazas y linajes (desplegables con ancla propia), las versiones de otros libros y las
       variantes que tienen ficha aparte. La lista agrupa las razas por naturaleza y ambientación
       (Cal, 24-12-2026). Las claves son el id de la ficha sin «lineage-». */
    const GRUPOS_RAZA = [
        ['comunes', '', 'Razas comunes', ['human', 'elf', 'dwarf', 'halfling']],
        ['exoticas', '', 'Razas exóticas', ['dragonborn', 'aarakocra', 'tabaxi', 'genasi', 'gnome', 'half-elf', 'half-orc', 'tiefling', 'aasimar', 'deep-gnome',
            'duergar', 'eladrin', 'sea-elf', 'shadar-kai', 'fairy', 'firbolg', 'githyanki', 'githzerai', 'goliath', 'harengon', 'kenku', 'owlin', 'tortle', 'triton',
            'locathah', 'verdan']],
        ['monstruosas', '', 'Razas monstruosas', ['goblin', 'kobold', 'bugbear', 'yuan-ti', 'hobgoblin', 'orc', 'lizardfolk', 'minotaur', 'centaur', 'grung']],
        ['eberron', '', 'Eberron', ['warforged', 'changeling', 'kalashtar', 'shifter']],
        ['theros', '', 'Theros', ['leonin', 'satyr']],
        ['ravnica', '', 'Rávnica', ['loxodon', 'simic-hybrid', 'vedalken', 'viashino-ua']],
        ['spelljammer', '', 'Spelljammer', ['elf-astral', 'giff', 'plasmoid', 'autognome', 'hadozee', 'thri-kreen']],
        ['ravenloft', '', 'Ravenloft', ['dhampir', 'hexblood', 'reborn']],
        ['otras', '', 'Otras ambientaciones', []],
        ['reglas', '', 'Reglas de linajes', ['lineage', 'custom']],
    ];
    // Raza oficial en español → su ficha completa.
    const SRD_RAZA = { enano: 'dwarf', elfo: 'elf', mediano: 'halfling', humano: 'human', draconido: 'dragonborn', gnomo: 'gnome', semielfo: 'half-elf', semiorco: 'half-orc', tiefling: 'tiefling' };
    // Variantes con ficha propia que se leen desde la raza principal. Las versiones de prueba (UA)
    // y los cuatro genasi no tienen tarjeta: viven en la página de su raza.
    const VARIANTES_RAZA = {
        elf: ['eladrin', 'sea-elf', 'shadar-kai', 'elf-astral'], dwarf: ['duergar'], gnome: ['deep-gnome'],
        autognome: ['autognome-ua'], giff: ['giff-ua'], hadozee: ['hadozee-ua'], kender: ['kender-ua-revised', 'kender-ua'], plasmoid: ['plasmoid-ua'],
        'thri-kreen': ['thri-kreen-ua'], owlin: ['owlfolk-ua'], harengon: ['rabbitfolk-ua'], reborn: ['revenant-ua'],
    };
    const GENASI = ['genasi-air', 'genasi-earth', 'genasi-fire', 'genasi-water'];
    const REGLAS_RAZA = new Set(['lineage', 'custom']); // páginas de reglas: se leen como ficha normal
    const claveRaza = (id) => (id === 'lineage' ? 'lineage' : String(id).replace(/^lineage-/, ''));
    const idRaza = (k) => (k === 'lineage' ? 'lineage' : `lineage-${k}`);
    const SIN_TARJETA = new Set([...Object.values(VARIANTES_RAZA).flat().filter((k) => /-ua(-|$)/.test(k)), ...GENASI]);
    const grupoRaza = (k) => (GRUPOS_RAZA.find(([, , , ks]) => ks.includes(k)) || GRUPOS_RAZA.find(([g]) => g === 'otras'))[0];
    // Ficha de raza en español (nombre ya corregido) o null.
    const fichaRaza = (k) => privadas.get(`razas/${idRaza(k)}`) || null;
    function razasCatalogo(d) {
        const srdDe = new Map();
        Object.entries(SRD_RAZA).forEach(([s, k]) => { const x = d.srd.find((y) => y.id === s); if (x) srdDe.set(k, x); });
        const claves = new Set([...srdDe.keys(), ...[...privadas.values()].filter((e) => e.cat === 'razas').map((e) => claveRaza(e.id))]);
        const out = [];
        const nVariantes = (k) => (VARIANTES_RAZA[k] || []).filter((v) => fichaRaza(v)).length;
        claves.forEach((k) => {
            if (SIN_TARJETA.has(k)) return;
            const x = srdDe.get(k), f = fichaRaza(k);
            const subs = Math.max(f && f.meta ? f.meta.subrazas : 0, x ? (x.subrazas || []).length : 0);
            out.push({ k, href: REGLAS_RAZA.has(k) ? `#/p/razas/${idRaza(k)}` : `#/razas/${x ? x.id : idRaza(k)}`, n: f ? f.n : x.n, en: x ? x.en : f.en, resumen: (f && f.meta && f.meta.resumen) || '',
                subs, variantes: nVariantes(k), grupo: grupoRaza(k), soloDm: f && !f.compartida });
        });
        const gs = GENASI.map(fichaRaza).filter(Boolean);
        if (gs.length) out.push({ k: 'genasi', href: '#/razas/genasi', n: 'Genasi', en: 'Genasi', resumen: (gs[0].meta && gs[0].meta.resumen) || '', subs: gs.length, variantes: 0, grupo: grupoRaza('genasi') });
        out.forEach((x) => { x.buscar = norm(`${x.n} ${x.en}`); });
        return out.sort((a, b) => orden.compare(a.n, b.n));
    }
    const sello = (n) => `<span class="wd-raza-sello" aria-hidden="true"><span>${esc(norm(n).replace(/[^a-z]/g, '').charAt(0).toUpperCase())}</span></span>`;
    function cuentaRaza(x) {
        const t = [x.subs ? `${x.subs} ${x.k === 'genasi' ? (x.subs === 1 ? 'tipo' : 'tipos') : x.subs === 1 ? 'subraza' : 'subrazas'}` : '', x.variantes ? `${x.variantes} ${x.variantes === 1 ? 'variante' : 'variantes'}` : ''].filter(Boolean);
        return t.length ? `<span class="wd-raza-subs">${esc(t.join(' · '))}</span>` : '';
    }
    async function vistaRazas() {
        const c = CAT.razas;
        pestañas('razas'); titulo(c.n);
        const d = await cargar('razas');
        const items = razasCatalogo(d);
        const grupos = GRUPOS_RAZA.filter(([g]) => items.some((x) => x.grupo === g));
        if (!grupos.some(([g]) => g === filtroCat['razas:g'])) filtroCat['razas:g'] = '';
        $vista.innerHTML = `${migas([[c.n]])}${cabecera(c)}
            <div class="wd-barra wd-barra-cat"><div class="wd-filtros">${campoNombre('wd-cq', filtroCat.razas || '', 'Filtrar razas por nombre', 'Nombre en español o en inglés…')}</div>
                <p class="wd-conteo" id="wd-cn" aria-live="polite"></p></div>
            <div class="wd-chips" role="group" aria-label="Ambientación">${[['', '', 'Todas']].concat(grupos).map(([g, emo, n]) => `<button type="button" class="wd-chip" data-g="${g}">${esc(n)}</button>`).join('')}</div>
            <div id="wd-razas"></div>${extrasPrivadas('razas')}`;
        const q = document.getElementById('wd-cq');
        const pintar = () => {
            filtroCat.razas = q.value;
            const g = filtroCat['razas:g'] || '';
            $vista.querySelectorAll('.wd-chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.g === g)));
            const t = norm(q.value.trim());
            const xs = items.filter((x) => (!g || x.grupo === g) && (!t || x.buscar.includes(t)));
            document.getElementById('wd-cn').textContent = `${xs.length} de ${items.length}`;
            document.getElementById('wd-razas').innerHTML = xs.length ? grupos.map(([gr, emo, n]) => {
                const ys = xs.filter((x) => x.grupo === gr);
                return ys.length ? `<section class="wd-razas-grupo" aria-labelledby="rz-${gr}"><h2 class="wd-subt" id="rz-${gr}">${esc(n)} <small>${ys.length}</small></h2>
                    <ul class="wd-razas">${ys.map((x) => `<li><a class="wd-raza" href="${esc(x.href)}">${sello(x.n)}<span class="wd-raza-txt">
                        <span class="wd-raza-n">${esc(x.n)}</span>${x.en && norm(x.en) !== norm(x.n) ? `<span class="wd-raza-en" lang="en">${esc(x.en)}</span>` : ''}
                        ${x.resumen ? `<span class="wd-raza-d">${esc(x.resumen)}</span>` : ''}${cuentaRaza(x)}${boot.admin && x.soloDm ? '<span class="wd-tag">Solo DM</span>' : ''}</span></a></li>`).join('')}</ul></section>` : '';
            }).join('') : sinResultados('Ninguna raza coincide con el filtro.');
        };
        q.addEventListener('input', pintar);
        $vista.querySelectorAll('.wd-chip').forEach((b) => b.addEventListener('click', () => { filtroCat['razas:g'] = b.dataset.g; pintar(); }));
        document.getElementById('wd-razas').addEventListener('click', (ev) => { if (ev.target.closest('[data-limpiar]')) { q.value = ''; filtroCat['razas:g'] = ''; pintar(); q.focus(); } });
        pintar();
    }

    // Texto de una ficha de raza en libros («## Libro») y subrazas («### Subraza»).
    function librosRaza(md) {
        const libros = [];
        let libro = null, sub = null;
        const nuevo = (n) => { libro = { libro: n, cuerpo: [], subs: [] }; libros.push(libro); sub = null; };
        String(md || '').split('\n').forEach((l) => {
            let m = /^##\s+(?!#)(.+?)\s*$/.exec(l);
            if (m) return nuevo(sinPunto(m[1]));
            m = /^###\s+(.+?)\s*$/.exec(l);
            if (!libro) nuevo('');
            if (m) { sub = { n: sinPunto(m[1]), md: [] }; libro.subs.push(sub); return; }
            (sub ? sub.md : libro.cuerpo).push(l);
        });
        libros.forEach((b) => { b.cuerpo = b.cuerpo.join('\n'); b.subs.forEach((s) => { s.md = s.md.join('\n'); }); });
        return libros;
    }
    const esUA = (t) => /unearthed arcana|\(ua\)/i.test(t || '');
    // «Alto elfo» = «Elfo alto»: mismas palabras, sin artículos ni preposiciones.
    const claveNombre = (t) => norm(t).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !['de', 'del', 'la', 'las', 'el', 'los', 'y'].includes(w)).sort().join(' ');
    const conTexto = (md) => md.split('\n').some((l) => l.trim() && !/^\s*(\*\*)?(fuente|source)\s*:/i.test(l.replace(/^\*+/, '')));
    function desplegable(id, n, html, etiqueta = '', ua = false) {
        return `<details class="wd-desp" id="${esc(id)}"><summary><span class="wd-desp-n">${esc(n)}</span>${ua ? ' <span class="wd-tag">UA</span>' : ''}${etiqueta ? ` <small>${esc(etiqueta)}</small>` : ''}</summary><div class="wd-texto">${html}</div></details>`;
    }
    async function vistaRaza(id) {
        pestañas('razas');
        const c = CAT.razas;
        const d = await cargar('razas');
        if (privadas.has(`razas/${id}`) || id === 'genasi') {
            // Una ficha con raza oficial gemela se lee en la página de esa raza (una sola dirección).
            const s = Object.keys(SRD_RAZA).find((k) => SRD_RAZA[k] === claveRaza(id));
            if (s && d.srd.some((x) => x.id === s)) { location.replace(`#/razas/${s}`); return; }
        }
        const x = d.srd.find((e) => e.id === id) || null;
        const k = x ? SRD_RAZA[x.id] : claveRaza(id);
        if (GENASI.includes(k)) { const g = fichaRaza(k); location.replace(`#/razas/genasi/s-${ancla(g ? g.en : k)}`); return; }
        if (!x && !privadas.has(`razas/${id}`) && id !== 'genasi') {
            return fichaNoLegible('razas', id, '<p class="wd-nota">Esta ficha no está disponible.</p>');
        }
        const leer = (fid) => api('leer', { cat: 'razas', id: fid }).then((r) => corregir(r.entrada)).catch(() => null);
        const genasi = id === 'genasi' ? (await Promise.all(GENASI.filter((g) => fichaRaza(g)).map((g) => leer(idRaza(g))))).filter(Boolean) : [];
        const e = id === 'genasi' ? null : await leer(idRaza(k));
        if (!x && !e && !genasi.length) return fichaNoLegible('razas', id, '<p class="wd-nota">Esta ficha no está disponible.</p>');
        const nombre = x ? x.n : e ? e.n : 'Genasi';
        const en = x ? x.en : e ? e.en : 'Genasi';
        titulo(nombre);
        const libros = e ? librosRaza(e.traduccion) : [];
        const libros0 = libros[0] || { libro: '', cuerpo: '', subs: [] };
        const corte = libros0.cuerpo.split('\n').findIndex((l) => /^\s*-\s+\*\*/.test(l));
        const intro = corte < 0 ? libros0.cuerpo : libros0.cuerpo.split('\n').slice(0, corte).join('\n');
        const rasgosMd = corte < 0 ? '' : libros0.cuerpo.split('\n').slice(corte).join('\n');
        const secs = [];   // [{id, n, html, subs: [[id, n]]}]
        if (genasi.length) {
            const g0 = librosRaza(genasi[0].traduccion)[0];
            const c0 = g0 ? g0.cuerpo.split('\n').findIndex((l) => /^\s*-\s+\*\*/.test(l)) : -1;
            const introG = g0 ? (c0 < 0 ? '' : g0.cuerpo.split('\n').slice(0, c0).join('\n')) : '';
            if (introG.trim()) secs.push({ id: 'descripcion', n: 'Descripción general', html: `<div class="wd-texto">${formato(introG)}</div>` });
            secs.push({ id: 'subrazas', n: 'Tipos de genasi', html: genasi.map((g) => desplegable(`s-${ancla(g.en)}`, g.n, formato(g.traduccion), g.libro)).join(''),
                subs: genasi.map((g) => [`s-${ancla(g.en)}`, g.n]) });
        } else {
            if (intro.trim()) secs.push({ id: 'descripcion', n: 'Descripción general', html: `<div class="wd-texto">${formato(intro)}</div>${libros0.libro ? `<p class="wd-nota">Según ${esc(libros0.libro)}.</p>` : ''}` });
            const rasgos = x ? seguro(x.html) : rasgosMd.trim() ? formato(rasgosMd) : '';
            if (rasgos) secs.push({ id: 'rasgos', n: 'Rasgos raciales', html: `<div class="wd-texto">${rasgos}</div>` });
            // Subrazas: primero las oficiales en español; luego las de cada libro (sin repetir nombres).
            const vistos = new Set();
            const subs = [];
            (x ? x.subrazas || [] : []).forEach((s) => { vistos.add(claveNombre(s.n)); subs.push({ id: `s-${ancla(s.n)}`, n: s.n, html: seguro(s.html), libro: 'Manual del Jugador' }); });
            libros.forEach((b) => b.subs.forEach((s) => {
                const kn = claveNombre(s.n);
                if (!conTexto(s.md) || vistos.has(kn)) return;
                vistos.add(kn);
                let sid = `s-${ancla(s.n)}`;
                while (subs.some((y) => y.id === sid)) sid += '-2';
                subs.push({ id: sid, n: s.n, html: formato(s.md), libro: b.libro, ua: esUA(b.libro) || esUA(s.md) });
            }));
            if (subs.length) secs.push({ id: 'subrazas', n: 'Subrazas y linajes', html: subs.map((s) => desplegable(s.id, s.n, s.html, s.libro, s.ua)).join(''), subs: subs.map((s) => [s.id, s.n]) });
            // Versiones de otros libros (el texto de la raza tal como lo publicó cada uno).
            const versiones = libros.slice(1).filter((b) => conTexto(b.cuerpo));
            if (versiones.length) secs.push({ id: 'versiones', n: 'Otras versiones', html: versiones.map((b) => desplegable(`v-${ancla(b.libro)}`, b.libro || 'Otra versión', formato(b.cuerpo), '', esUA(b.libro))).join(''),
                subs: versiones.map((b) => [`v-${ancla(b.libro)}`, b.libro || 'Otra versión']) });
        }
        const variantes = (VARIANTES_RAZA[k] || []).map((v) => fichaRaza(v)).filter(Boolean);
        if (variantes.length) {
            secs.push({ id: 'variantes', n: 'Variantes adicionales', html: `<ul class="wd-razas wd-razas-mini">${variantes.map((v) => `<li><a class="wd-raza" href="#/razas/${esc(v.id)}">${sello(v.n)}<span class="wd-raza-txt"><span class="wd-raza-n">${esc(v.n)}</span>${v.en && norm(v.en) !== norm(v.n) ? `<span class="wd-raza-en" lang="en">${esc(v.en)}</span>` : ''}${v.meta && v.meta.resumen ? `<span class="wd-raza-d">${esc(v.meta.resumen)}</span>` : ''}</span></a></li>`).join('')}</ul>` });
        }
        // Una variante (Eladrín, Duergar…) recuerda de qué raza es.
        const padreK = Object.keys(VARIANTES_RAZA).find((p) => VARIANTES_RAZA[p].includes(k));
        const padreX = padreK && (d.srd.find((y) => SRD_RAZA[y.id] === padreK) || fichaRaza(padreK));
        const padreHref = padreX ? `#/razas/${padreX.id}` : '';
        const fuente = e && e.libro ? `Fuente: <cite>${esc(e.libro)}</cite>` : '';
        const linea = [padreX ? `Variante de <a href="${esc(padreHref)}">${esc(padreX.n)}</a>` : '', fuente, boot.admin && e && !e.compartida ? '<span class="wd-tag">Solo DM</span>' : ''].filter(Boolean).join(' · ');
        const base = `#/razas/${esc(id)}/`;
        $vista.innerHTML = `${migas([[c.n, '#/razas'], [nombre]])}
            <article class="wd-ficha wd-ficha-ancha wd-raza-pag">${cabFicha('razas', nombre, en && norm(en) !== norm(nombre) ? en : '', linea)}
                <div class="wd-lectura">
                    <aside class="wd-lateral"><details${ANCHO.matches ? ' open' : ''}><summary>En esta página</summary>
                        <nav aria-label="Secciones de ${esc(nombre)}">${secs.map((s) => `<a href="${base}${s.id}" data-sec="${s.id}">${esc(s.n)}</a>${(s.subs || []).map(([sid, sn]) => `<a href="${base}${esc(sid)}" class="wd-lat-sub">${esc(sn)}</a>`).join('')}`).join('')}</nav></details></aside>
                    <div class="wd-cuerpo">
                        ${secs.map((s) => `<section class="wd-rasgo" id="${s.id}"><h2 class="wd-subt wd-subt-sec">${esc(s.n)}</h2>${s.html}</section>`).join('') || '<p class="wd-vacio">Aún no hay texto de esta raza.</p>'}
                        ${e && e.original.trim() ? `<details class="wd-original"><summary>Texto original (inglés)</summary><div class="wd-texto" lang="en">${formato(e.original)}</div></details>` : ''}
                        ${boot.admin && e ? `<footer class="wd-acciones"><a class="wd-btn" href="#/p/razas/${esc(e.id)}/editar">Editar</a>${enlaceOriginal(e.url)}</footer>` : x ? `<footer>${enlaceOriginal(x.wikidot)}</footer>` : ''}
                        <nav class="wd-sub-pie" aria-label="Volver"><a class="wd-btn wd-sub-volver" href="${padreHref || '#/razas'}"><span aria-hidden="true">‹</span> Volver a ${esc(padreX ? padreX.n : c.n)}</a></nav>
                    </div>
                </div>
            </article>`;
        espiarSecciones($vista);
    }

    /* -------------------------------------------------------------- razas, trasfondos, dotes */
    async function vistaSimple(cat, id) {
        if (cat === 'razas') return id ? vistaRaza(id) : vistaRazas();
        pestañas(cat);
        const d = await cargar(cat);
        const c = CAT[cat];
        if (id) {
            const x = d.srd.find((e) => e.id === id);
            if (!x) return error('No encontré esa entrada.');
            titulo(x.n);
            $vista.innerHTML = `${migas([[c.n, '#/' + cat], [x.n]])}
                <article class="wd-ficha">
                    ${cabFicha(cat, x.n, x.en, esOpcional(cat, x.id) ? OPCIONAL : '')}
                    <div class="wd-texto">${seguro(x.html)}</div>
                    ${(x.subrazas || []).map((s) => `<section class="wd-rasgo"><h3>${esc(s.n)}</h3><div class="wd-texto">${seguro(s.html)}</div></section>`).join('')}
                    ${enlaceGemela(cat, x.en)}<footer>${enlaceOriginal(x.wikidot)}</footer>
                </article>`;
            return;
        }
        titulo(c.n);
        // Catálogo único en orden alfabético: las entradas con texto oficial en español, las del
        // índice de la wiki y las demás fichas de la biblioteca, todas con el mismo aspecto. Cada
        // nombre sale una vez (la ficha gemela de una entrada oficial se abre desde esa entrada).
        const items = catalogo(cat, d);
        $vista.innerHTML = `${migas([[c.n]])}${cabecera(c)}
            <div class="wd-barra wd-barra-cat"><div class="wd-filtros">${campoNombre('wd-cq', filtroCat[cat] || '', `Filtrar ${c.n.toLowerCase()} por nombre`, 'Nombre en español o en inglés…')}</div>
                <p class="wd-conteo" id="wd-cn" aria-live="polite"></p></div>
            <section class="wd-indice wd-catalogo" id="wd-catalogo" aria-label="${esc(c.n)}"></section>
            ${extrasPrivadas(cat)}`;
        const q = document.getElementById('wd-cq');
        const pintar = () => {
            filtroCat[cat] = q.value;
            const t = norm(q.value.trim());
            const xs = t ? items.filter((x) => x.buscar.includes(t)) : items;
            document.getElementById('wd-cn').textContent = `${xs.length} de ${items.length}`;
            const letras = new Map();
            xs.forEach((x) => { const l = norm(x.n).replace(/[^a-z0-9]/g, '').charAt(0).toUpperCase() || '#'; if (!letras.has(l)) letras.set(l, []); letras.get(l).push(x); });
            document.getElementById('wd-catalogo').innerHTML = xs.length ? [...letras].map(([l, ys]) => `<div class="wd-grupo"><h3>${esc(l)}</h3><ul>${ys.map((x) => `<li>${x.href ? `<a href="${esc(x.href)}">${esc(x.n)}</a>` : `<span class="wd-sin-ficha">${esc(x.n)}</span>`}${x.en && norm(x.en) !== norm(x.n) ? ` <small lang="en">${esc(x.en)}</small>` : ''}${x.racial ? ' <span class="wd-tag">Racial</span>' : ''}${x.subs ? `<span class="wd-cat-sub">${esc(x.subs)}</span>` : ''}${boot.admin && x.soloDm ? ' · Solo DM' : ''}</li>`).join('')}</ul></div>`).join('')
                : sinResultados('Ningún nombre coincide con el filtro.');
        };
        q.addEventListener('input', pintar);
        document.getElementById('wd-catalogo').addEventListener('click', (ev) => { if (ev.target.closest('[data-limpiar]')) { q.value = ''; pintar(); q.focus(); } });
        pintar();
    }
    // Entradas del catálogo de razas, trasfondos o dotes: [{n, en, href, buscar, subs, racial}].
    const filtroCat = {};
    function catalogo(cat, d) {
        const out = [], ids = new Set(), claves = new Set();
        d.srd.forEach((x) => {
            claves.add(clavEn(x.en));
            const subs = (x.subrazas || []).map((s) => s.n).join(', ');
            out.push({ n: x.n, en: x.en, href: `#/${cat}/${x.id}`, subs });
        });
        const añadir = (x, racial = false) => {
            if (x.id && ids.has(x.id)) return;
            const p = x.id ? fichaDe(cat, x.id) : null;
            const en = sinPrefijo(cat, p ? p.en : x.en);
            if (claves.has(clavEn(en)) || claves.has(clavEn(x.en))) return; // gemela de una entrada oficial
            if (x.id) ids.add(x.id);
            out.push({ n: p ? p.n : (NOMBRE_FICHA[x.id] || sinPrefijo(cat, x.n)), en, href: x.id ? fichaLocal(cat, x.id) : '', racial, soloDm: p && !p.compartida });
            if (x.id) refIndice.set(`${cat}/${x.id}`, x);
        };
        (d.indice || []).forEach((x) => añadir(x));
        (d.raciales || []).forEach((x) => añadir(x, true));
        [...privadas.values()].filter((e) => e.cat === cat).forEach((e) => añadir({ id: e.id, n: e.n, en: e.en }));
        out.forEach((x) => { x.buscar = norm(`${x.n} ${x.en} ${x.subs || ''}`); });
        return out.sort((a, b) => orden.compare(a.n, b.n));
    }

    /* -------------------------------------------------------------- fichas dentro de las listas */
    // Fichas de una categoría con datos de lista (nivel, escuela, tipo, rareza…); la gemela de una
    // entrada oficial (mismo nombre en inglés) no se repite.
    function fichasDeLista(cat, oficiales) {
        const enes = new Set(oficiales.map((x) => clavEn(x.en)));
        return [...privadas.values()].filter((e) => e.cat === cat && e.meta && !enes.has(clavEn(e.en)));
    }
    // Páginas que reúnen otras (listas por clase, por libro…), plegadas al final de la sección.
    function listaFichas(titulo, xs, cat, agrupar = false) {
        if (!xs.length) return '';
        const grupos = agrupar ? [...new Set(xs.map((x) => x.grupo))].sort((a, b) => (a === 'Otras') - (b === 'Otras') || orden.compare(a, b)) : [''];
        return `<details class="wd-desp wd-listas"><summary><span class="wd-desp-n">${esc(titulo)}</span> <small>${xs.length}</small></summary>
            <div class="wd-indice">${grupos.map((g) => `<div class="wd-grupo">${g ? `<h3>${esc(g)}</h3>` : ''}<ul>${xs.filter((x) => !g || x.grupo === g).map((x) => `<li><a href="#/p/${cat}/${esc(x.id)}">${esc(x.n)}</a>${boot.admin && !x.compartida ? ' · Solo DM' : ''}</li>`).join('')}</ul></div>`).join('')}</div></details>`;
    }

    /* -------------------------------------------------------------- equipamiento */
    // Secciones de equipo normal (las páginas de la wiki con sus tablas); sus fichas hijas (venenos,
    // armas de asedio) cuelgan de ellas. Las armas y armaduras del gremio están en la Armería.
    const EQUIPO = ['weapons', 'armor', 'adventuring-gear', 'tools', 'trinkets', 'firearms', 'explosives', 'poisons', 'siege-equipment', 'currency'];
    const esEquipo = (id) => EQUIPO.some((p) => id === p || String(id).startsWith(`${p}-`));
    async function vistaEquipo() {
        const c = CAT.equipo;
        pestañas('equipo'); titulo(c.n);
        const d = await cargar('objetos');
        const secs = EQUIPO.map((id) => (d.indice || []).find((x) => x.id === id)).filter(Boolean);
        $vista.innerHTML = `${migas([[c.n]])}${cabecera(c)}
            <ul class="wd-razas wd-equipo">${secs.map((x) => {
                const f = fichaDe('objetos', x.id);
                const hijas = [...privadas.values()].filter((e) => e.cat === 'objetos' && e.id.startsWith(`${x.id}-`)).length;
                return `<li><a class="wd-raza" href="${esc(fichaLocal('objetos', x.id))}">${sello(f ? f.n : x.n)}<span class="wd-raza-txt"><span class="wd-raza-n">${esc(f ? f.n : x.n)}</span>
                    <span class="wd-raza-en" lang="en">${esc(x.en)}</span>${hijas ? `<span class="wd-raza-subs">${hijas} ${hijas === 1 ? 'ficha' : 'fichas'}</span>` : ''}</span></a></li>`;
            }).join('')}</ul>
            <p class="wd-nota">Las armas y armaduras que vende el gremio, con sus precios en la campaña, están en <a href="../armeria/">Armas y Armaduras</a>. Las tablas de equipo de las reglas básicas, en <a href="#/reglas">Reglas</a>.</p>`;
    }

    /* -------------------------------------------------------------- objetos mágicos */
    const filtroObj = { tipo: '', rareza: '', texto: '' };
    const RAREZAS = ['Común', 'Poco común', 'Raro', 'Muy raro', 'Legendario', 'Artefacto', 'Único', 'Variable'];
    async function vistaObjetos() {
        pestañas('objetos'); titulo('Objetos mágicos');
        const d = await cargar('objetos');
        // Una sola lista: los objetos oficiales en español y los de las fichas (tipo, rareza y sintonía
        // leídos de su texto). Las listas por libro o por tipo van al final; el equipo, en Equipamiento.
        const todos = d.srd.map((x) => ({ ...x, href: `#/objetos/${x.id}` }))
            .concat(fichasDeLista('objetos', d.srd).map((e) => ({ ...e.meta, id: e.id, n: e.n, en: e.en, href: `#/p/objetos/${e.id}` })))
            .sort((a, b) => orden.compare(a.n, b.n));
        const listas = [...privadas.values()].filter((e) => e.cat === 'objetos' && !e.meta && !esEquipo(e.id))
            .map((e) => ({ ...e, n: e.n.replace(/^objetos m[aá]gicos:\s*/i, ''), grupo: /por origen/i.test(e.grupo) ? 'Por libro' : /por tipo/i.test(e.grupo) ? 'Por tipo' : 'Otras' }))
            .sort((a, b) => orden.compare(a.n, b.n));
        const tipos = [...new Set(todos.map((x) => x.tipo))].sort((a, b) => a.localeCompare(b, 'es'));
        $vista.innerHTML = `${migas([['Objetos mágicos']])}${cabecera(CAT.objetos)}
            <div class="wd-barra">
                ${botonFiltros()}
                <div class="wd-panel" id="wd-panel"><div class="wd-filtros">
                    ${campoNombre('wd-oq', filtroObj.texto, 'Filtrar objetos por nombre')}
                    <label class="wd-sel"><span class="wd-etq">Tipo:</span><select id="wd-otipo">${opciones(tipos, filtroObj.tipo, 'Todos')}</select></label>
                    <label class="wd-sel"><span class="wd-etq">Rareza:</span><select id="wd-orar">${opciones(RAREZAS, filtroObj.rareza, 'Todas')}</select></label>
                </div></div>
            </div>
            <div id="wd-res"></div>
            ${listaFichas('Listas de objetos mágicos', listas, 'objetos', true)}
            ${extrasPrivadas('objetos')}
            <p class="wd-nota">Las armas, armaduras, herramientas y el resto del equipo normal están en <a href="#/equipo">Equipamiento</a>.</p>`;
        const pintar = () => {
            contarFiltros([filtroObj.tipo, filtroObj.rareza, filtroObj.texto.trim()].filter(Boolean).length);
            const t = norm(filtroObj.texto);
            const xs = todos.filter((x) => (!filtroObj.tipo || x.tipo === filtroObj.tipo) && (!filtroObj.rareza || x.rareza === filtroObj.rareza)
                && (!t || norm(x.n).includes(t) || norm(x.en).includes(t)));
            document.getElementById('wd-res').innerHTML = xs.length ? `<p class="wd-cuenta"><strong>${xs.length}</strong> ${xs.length === 1 ? 'objeto' : 'objetos'}</p><div class="wd-tabla"><table class="wd-lista">
                <thead><tr><th scope="col">Objeto</th><th scope="col">Tipo</th><th scope="col">Rareza</th><th scope="col">Sintonía</th></tr></thead>
                <tbody>${xs.map((x) => `<tr><td><a href="${esc(x.href)}">${esc(x.n)}</a></td><td>${esc(x.tipo)}</td>
                    <td><span class="wd-rareza" data-r="${esc(norm(x.rareza).replace(/\s+/g, '-'))}">${esc(x.rareza)}</span></td><td data-et="Sintonía:"${x.sintonia ? '' : ' class="wd-vacia"'}>${x.sintonia ? 'Sí' : '—'}</td></tr>`).join('')}</tbody>
            </table></div>` : sinResultados('Ningún objeto coincide con esos filtros.');
        };
        document.getElementById('wd-oq').addEventListener('input', (e) => { filtroObj.texto = e.target.value; pintar(); });
        document.getElementById('wd-otipo').addEventListener('change', (e) => { filtroObj.tipo = e.target.value; pintar(); });
        document.getElementById('wd-orar').addEventListener('change', (e) => { filtroObj.rareza = e.target.value; pintar(); });
        prepararFiltros();
        alLimpiar(() => { Object.assign(filtroObj, { tipo: '', rareza: '', texto: '' }); return vistaObjetos(); });
        pintar();
    }
    async function vistaObjeto(id) {
        pestañas('objetos');
        const x = (await cargar('objetos')).srd.find((e) => e.id === id);
        if (!x) return error('No encontré ese objeto.');
        titulo(x.n);
        $vista.innerHTML = `${migas([['Objetos mágicos', '#/objetos'], [x.n]])}
            <article class="wd-ficha">
                ${cabFicha('objetos', x.n, x.en, `${esc(x.tipo)}, <span class="wd-rareza" data-r="${esc(norm(x.rareza).replace(/\s+/g, '-'))}">${esc(x.rareza.toLowerCase())}</span>${x.sintonia ? ' (requiere sintonización)' : ''}`)}
                <div class="wd-texto">${seguro(x.html)}</div>
                ${x.variantes.length ? `<p class="wd-listas"><strong>Variantes:</strong> ${x.variantes.map(esc).join(', ')}</p>` : ''}
                ${enlaceGemela('objetos', x.en)}
            </article>`;
    }

    /* -------------------------------------------------------------- bestiario */
    const TAMANOS = ['Diminuto', 'Pequeño', 'Mediano', 'Grande', 'Enorme', 'Gargantuesco'];
    const VDS = ['0', '1/8', '1/4', '1/2', ...Array.from({ length: 30 }, (_, i) => String(i + 1))];
    const vdNum = (v) => (String(v).includes('/') ? 1 / Number(String(v).split('/')[1]) : Number(v));
    const ORDEN_MON = { n: 'Nombre', vd: 'Desafío', tipo: 'Tipo', tam: 'Tamaño' };
    const filtroMon = { texto: '', tipo: '', tam: '', min: '0', max: '30', grupo: '', seccion: '', leg: false, conj: false, orden: 'n' };
    const CARS = ['FUE', 'DES', 'CON', 'INT', 'SAB', 'CAR'];
    const CARS_N = ['Fuerza', 'Destreza', 'Constitución', 'Inteligencia', 'Sabiduría', 'Carisma'];
    const modif = (v) => Math.floor((v - 10) / 2);
    const signo = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
    // «18d8 + 54» → dado que se tira con un clic (el texto ya viene escapado).
    const conDados = (t) => t.replace(/\b(\d+d\d+(?:\s?[+−-]\s?\d+)?)\b/g, (m) => `<span class="wd-dado" data-tirada="${m.replace(/\s+/g, '').replace(/−/g, '-')}">${m}</span>`);
    // «Des +5, Sigilo +7» → cada bonificador tira 1d20 con un clic.
    const conBonos = (t) => t.replace(/([+−-])(\d+)\b(?![^<]*>)/g, (m, sg, n) => `<span class="wd-dado wd-mod" data-tirada="1d20${sg === '+' ? '+' : '-'}${n}">${m}</span>`);

    function filaMonstruo(m) {
        return `<tr>
            <td><a href="#/monstruos/${esc(m.id)}">${esc(m.n)}</a>${m.legendarias.length ? ' <span class="wd-tag" title="Acciones legendarias">L</span>' : ''}${m.conjuros ? ' <span class="wd-tag" title="Lanza conjuros">C</span>' : ''}<small class="wd-mon-en">${esc(m.en)}</small></td>
            <td class="wd-c-vd" data-et="VD">${esc(m.vd)}</td><td>${esc(m.tipo)}</td><td class="wd-c-tam">${esc(m.tam)}</td>
            <td class="wd-c-num" data-et="CA">${m.ca}</td><td class="wd-c-num" data-et="PG">${m.pg}</td></tr>`;
    }

    async function vistaMonstruos() {
        pestañas('monstruos'); titulo('Bestiario');
        const d = await cargar('monstruos');
        const lista = d.srd;
        const tipos = [...new Set(lista.map((m) => m.tipo))].sort((a, b) => a.localeCompare(b, 'es'));
        const grupos = [...new Set(lista.map((m) => m.grupo).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
        const secciones = [...new Set(lista.map((m) => m.seccion))];
        $vista.innerHTML = `${migas([['Bestiario']])}${cabecera(CAT.monstruos)}
            <div class="wd-barra">
                ${botonFiltros()}
                <div class="wd-panel" id="wd-panel">
                    <div class="wd-filtros">
                        ${campoNombre('wd-mq', filtroMon.texto, 'Filtrar monstruos por nombre', 'Filtrar por nombre (español o inglés)…')}
                        <label class="wd-sel"><span class="wd-etq">Tipo:</span><select id="wd-mtipo">${opciones(tipos, filtroMon.tipo, 'Todos')}</select></label>
                        <label class="wd-sel"><span class="wd-etq">Familia:</span><select id="wd-mgrupo">${opciones(grupos, filtroMon.grupo, 'Todas')}</select></label>
                        <label class="wd-sel"><span class="wd-etq">Sección:</span><select id="wd-msec">${opciones(secciones, filtroMon.seccion, 'Monstruos, animales y PNJ')}</select></label>
                    </div>
                    <div class="wd-chips" role="group" aria-labelledby="wd-tam-et"><span class="wd-chips-et" id="wd-tam-et">Tamaño:</span>
                        <button type="button" data-tam="">Todos</button>${TAMANOS.map((t) => `<button type="button" data-tam="${esc(t)}">${esc(t)}</button>`).join('')}
                    </div>
                    <div class="wd-filtros">
                        <div class="wd-sel" role="group" aria-labelledby="wd-vd-et"><span class="wd-etq" id="wd-vd-et">Desafío de</span>
                            <select id="wd-mmin" aria-label="Desafío mínimo">${VDS.map((v) => `<option${v === filtroMon.min ? ' selected' : ''}>${v}</option>`).join('')}</select>
                            <span class="wd-etq">a</span>
                            <select id="wd-mmax" aria-label="Desafío máximo">${VDS.map((v) => `<option${v === filtroMon.max ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
                        <label class="wd-check"><input type="checkbox" id="wd-mleg"${filtroMon.leg ? ' checked' : ''}> Legendario</label>
                        <label class="wd-check"><input type="checkbox" id="wd-mconj"${filtroMon.conj ? ' checked' : ''}> Lanza conjuros</label>
                        <label class="wd-sel"><span class="wd-etq">Ordenar por:</span><select id="wd-morden">${Object.entries(ORDEN_MON).map(([k, t]) => `<option value="${k}"${k === filtroMon.orden ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
                        <button type="button" class="wd-btn" id="wd-mlimpiar">Quitar filtros</button>
                    </div>
                </div>
            </div>
            <div id="wd-res"></div>
            ${extrasPrivadas('monstruos')}
            <p class="wd-nota">Abre un monstruo para ver su perfil completo: los dados, las tiradas de salvación y los ataques se tiran con un clic.</p>`;
        const pintar = () => {
            $vista.querySelectorAll('[data-tam]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tam === filtroMon.tam)));
            contarFiltros([filtroMon.texto.trim(), filtroMon.tipo, filtroMon.tam, filtroMon.grupo, filtroMon.seccion,
                filtroMon.min !== '0' || filtroMon.max !== '30', filtroMon.leg, filtroMon.conj].filter(Boolean).length);
            const t = norm(filtroMon.texto.trim());
            const [lo, hi] = [vdNum(filtroMon.min), vdNum(filtroMon.max)].sort((a, b) => a - b);
            const xs = lista.filter((m) => (!filtroMon.tipo || m.tipo === filtroMon.tipo) && (!filtroMon.tam || m.tam === filtroMon.tam)
                && (!filtroMon.grupo || m.grupo === filtroMon.grupo) && (!filtroMon.seccion || m.seccion === filtroMon.seccion)
                && m.vdn >= lo && m.vdn <= hi && (!filtroMon.leg || m.legendarias.length) && (!filtroMon.conj || m.conjuros)
                && (!t || norm(m.n).includes(t) || norm(m.en).includes(t)));
            const porNombre = (a, b) => a.n.localeCompare(b.n, 'es');
            const orden = {
                n: porNombre,
                vd: (a, b) => a.vdn - b.vdn || porNombre(a, b),
                tipo: (a, b) => a.tipo.localeCompare(b.tipo, 'es') || porNombre(a, b),
                tam: (a, b) => TAMANOS.indexOf(a.tam) - TAMANOS.indexOf(b.tam) || porNombre(a, b),
            }[filtroMon.orden] || porNombre;
            xs.sort(orden);
            document.getElementById('wd-res').innerHTML = xs.length ? `<p class="wd-cuenta"><strong>${xs.length}</strong> de ${lista.length} monstruos</p>
                <div class="wd-tabla"><table class="wd-lista wd-lista-mon">
                    <thead><tr><th scope="col">Monstruo</th><th scope="col" class="wd-c-vd"><abbr title="Valor de desafío">VD</abbr></th><th scope="col">Tipo</th><th scope="col" class="wd-c-tam">Tamaño</th><th scope="col" class="wd-c-num"><abbr title="Clase de armadura">CA</abbr></th><th scope="col" class="wd-c-num"><abbr title="Puntos de golpe">PG</abbr></th></tr></thead>
                    <tbody>${xs.map(filaMonstruo).join('')}</tbody>
                </table></div>` : sinResultados('Ningún monstruo coincide con esos filtros.');
        };
        const enlazar = (sel, ev, fn) => document.getElementById(sel).addEventListener(ev, (e) => { fn(e.target); pintar(); });
        $vista.querySelectorAll('[data-tam]').forEach((b) => b.addEventListener('click', () => { filtroMon.tam = b.dataset.tam; pintar(); }));
        enlazar('wd-mq', 'input', (el) => { filtroMon.texto = el.value; });
        enlazar('wd-mtipo', 'change', (el) => { filtroMon.tipo = el.value; });
        enlazar('wd-mgrupo', 'change', (el) => { filtroMon.grupo = el.value; });
        enlazar('wd-msec', 'change', (el) => { filtroMon.seccion = el.value; });
        enlazar('wd-mmin', 'change', (el) => { filtroMon.min = el.value; });
        enlazar('wd-mmax', 'change', (el) => { filtroMon.max = el.value; });
        enlazar('wd-mleg', 'change', (el) => { filtroMon.leg = el.checked; });
        enlazar('wd-mconj', 'change', (el) => { filtroMon.conj = el.checked; });
        enlazar('wd-morden', 'change', (el) => { filtroMon.orden = el.value; });
        const limpiar = () => {
            Object.assign(filtroMon, { texto: '', tipo: '', tam: '', min: '0', max: '30', grupo: '', seccion: '', leg: false, conj: false, orden: 'n' });
            return vistaMonstruos();
        };
        document.getElementById('wd-mlimpiar').addEventListener('click', limpiar);
        prepararFiltros();
        alLimpiar(limpiar);
        pintar();
    }

    // Rasgo o acción: el nombre va al principio del primer párrafo, como en el libro.
    function bloqueMon(i, legendaria) {
        const cuerpo = seguro(i.html);
        const nombre = `<strong class="wd-mon-n">${legendaria ? esc(i.n) : `<em>${esc(i.n)}</em>`}.</strong> `;
        return `<div class="wd-mon-item" id="${esc(i.a)}">${cuerpo.startsWith('<p>') ? cuerpo.replace('<p>', `<p>${nombre}`) : `<p>${nombre}</p>${cuerpo}`}</div>`;
    }
    // «+12 a impactar» dentro de las acciones → se tira 1d20+12 con un clic.
    function tiradasDeAtaque(raiz) {
        const caminante = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
        const nodos = [];
        while (caminante.nextNode()) if (/[+−-]\d+ a impactar/.test(caminante.currentNode.nodeValue)) nodos.push(caminante.currentNode);
        nodos.forEach((n) => {
            if (n.parentElement.closest('.wd-dado')) return;
            const span = document.createElement('span');
            span.innerHTML = esc(n.nodeValue).replace(/([+−-])(\d+)( a impactar)/g, (m, sg, v, resto) => `<span class="wd-dado wd-mod" data-tirada="1d20${sg === '+' ? '+' : '-'}${v}">${sg}${v}</span>${resto}`);
            n.replaceWith(...span.childNodes);
        });
    }

    async function vistaMonstruo(id) {
        pestañas('monstruos');
        const d = await cargar('monstruos');
        const m = d.srd.find((x) => x.id === id);
        if (!m) return error('No encontré ese monstruo.');
        titulo(m.n);
        const campo = (k) => (m.campos.find(([n]) => n === k) || [])[1];
        const arriba = ['Clase de Armadura', 'Puntos de golpe', 'Velocidad'];
        const linea = (k, v) => `<p><strong>${esc(k)}</strong> ${v}</p>`;
        const resto = m.campos.filter(([k]) => !arriba.includes(k)).map(([k, v]) => linea(k, ['Tiradas de salvación', 'Habilidades'].includes(k) ? conBonos(esc(v)) : esc(v))).join('');
        const familia = m.grupo ? d.srd.filter((x) => x.grupo === m.grupo && x.id !== m.id)
            .sort((a, b) => (a.sub === m.sub ? 0 : 1) - (b.sub === m.sub ? 0 : 1) || a.vdn - b.vdn || a.n.localeCompare(b.n, 'es')) : [];
        const extras = [];
        if (m.grupo && d.grupos[m.grupo]) extras.push([`Sobre ${m.grupo.toLowerCase()}`, d.grupos[m.grupo]]);
        if (m.seccion === 'Personajes no jugadores' && d.grupos['Personalizar un PNJ']) extras.push(['Personalizar un PNJ', d.grupos['Personalizar un PNJ']]);
        const vital = (icono, k, v) => `<div class="wd-mon-vital">${ico(icono)}<strong>${esc(k)}</strong><span>${v}</span></div>`;
        // Rasgos a un lado y acciones (con reacciones y legendarias) al otro: dos columnas solo
        // si existen los dos grupos y hay espacio; un rasgo nunca se parte entre columnas.
        const rasgos = m.rasgos.length ? `<h3 class="wd-mon-sec">Rasgos</h3>${m.rasgos.map((i) => bloqueMon(i)).join('')}` : '';
        const acciones = [
            m.acciones.length ? `<h3 class="wd-mon-sec">Acciones</h3>${m.acciones.map((i) => bloqueMon(i)).join('')}` : '',
            m.reacciones.length ? `<h3 class="wd-mon-sec">Reacciones</h3>${m.reacciones.map((i) => bloqueMon(i)).join('')}` : '',
            m.legendarias.length ? `<h3 class="wd-mon-sec">Acciones legendarias</h3>${m.leg_intro ? `<p>${esc(m.leg_intro)}</p>` : ''}${m.legendarias.map((i) => bloqueMon(i, true)).join('')}` : '',
        ].join('');
        // El grabado del dragón solo acompaña a los dragones; el resto usa el emblema del bestiario.
        const dragon = m.tipo === 'Dragón';
        $vista.innerHTML = `${migas([['Bestiario', '#/monstruos'], ...(m.grupo ? [[m.grupo, '#/monstruos']] : []), [m.n]])}
            <article class="wd-ficha wd-mon">
                <div class="wd-mon-cab${dragon ? ' wd-con-arte' : ''}">
                    <div class="wd-mon-principal">
                        ${cabFicha('monstruos', m.n, m.en, esc(m.linea))}
                        <div class="wd-mon-vitales">
                            ${vital('escudo', 'Clase de Armadura', esc(campo('Clase de Armadura') || String(m.ca)))}
                            ${vital('corazon', 'Puntos de golpe', conDados(esc(campo('Puntos de golpe') || String(m.pg))))}
                            ${vital('velocidad', 'Velocidad', esc(campo('Velocidad') || '—'))}
                        </div>
                        <div class="wd-mon-car" role="table" aria-label="Características"><div role="row">
                            ${CARS.map((c, k) => `<div role="cell"><abbr title="${CARS_N[k]}">${c}</abbr>${m.car[k]}
                                <span class="wd-dado wd-mod" data-tirada="1d20${modif(m.car[k]) >= 0 ? '+' : '-'}${Math.abs(modif(m.car[k]))}" title="Tirar 1d20 ${signo(modif(m.car[k]))}">(${signo(modif(m.car[k]))})</span></div>`).join('')}
                        </div></div>
                    </div>
                    ${dragon ? '<div class="wd-mon-arte" aria-hidden="true"></div>' : ''}
                </div>
                <div class="wd-mon-bloque wd-mon-campos">
                    ${resto}
                    ${linea('Desafío', `${esc(m.vd)} (${Number(m.px).toLocaleString('es')} PX)${m.bc ? ` · bonificador por competencia ${signo(m.bc)}` : ''}`)}
                </div>
                ${rasgos || acciones ? `<div class="wd-texto wd-mon-texto${rasgos && acciones ? ' wd-mon-cols' : ''}">
                    ${rasgos ? `<section class="wd-mon-grupo">${rasgos}</section>` : ''}
                    ${acciones ? `<section class="wd-mon-grupo">${acciones}</section>` : ''}
                </div>` : ''}
                ${(m.variantes || []).map((v) => `<aside class="wd-mon-variante"><h3>${esc(v.n)}</h3><div class="wd-texto">${seguro(v.html)}</div></aside>`).join('')}
                ${m.desc ? `<section class="wd-mon-desc"><h3>Descripción</h3><div class="wd-texto">${seguro(m.desc)}</div></section>` : ''}
                ${extras.map(([t, h]) => `<details class="wd-original"><summary>${esc(t)}</summary><div class="wd-texto">${seguro(h)}</div></details>`).join('')}
                ${familia.length ? `<p class="wd-listas"><strong>${esc(m.grupo)}:</strong> ${familia.map((x) => `<a href="#/monstruos/${esc(x.id)}">${esc(x.n)}</a>`).join(' · ')}</p>` : ''}
                <footer><small class="wd-nota">SRD 5.1 en español, página ${m.pag} · ${esc(m.seccion)} · distancias en pies.</small></footer>
            </article>`;
        const texto = $vista.querySelector('.wd-mon-texto');
        if (texto) tiradasDeAtaque(texto);
    }

    /* -------------------------------------------------------------- reglas */
    async function vistaReglas(id) {
        pestañas('reglas');
        const lista = await cargar('reglas');
        if (id) {
            const r = lista.find((x) => x.id === id);
            if (!r) return error('No encontré esa regla.');
            titulo(r.n);
            const hermanas = lista.filter((x) => x.grupo === r.grupo);
            $vista.innerHTML = `${migas([['Reglas', '#/reglas'], [r.grupo, '#/reglas'], [r.n]])}
                <article class="wd-ficha wd-ficha-ancha">
                    ${cabFicha('reglas', r.n, r.en.replace(/^\d+\.\s*/, ''), `${esc(r.grupo)}${esOpcional('reglas', r.id) ? ` ${OPCIONAL}` : ''}`)}
                    <div class="wd-lectura">
                        <aside class="wd-lateral"><details${ANCHO.matches ? ' open' : ''}><summary>${esc(r.grupo)}</summary>
                            <nav aria-label="${esc(r.grupo)}">${hermanas.map((x) => `<a href="#/reglas/${esc(x.id)}"${x.id === r.id ? ' aria-current="page"' : ''}>${esc(x.n)}${esOpcional('reglas', x.id) ? ` ${OPCIONAL}` : ''}</a>`).join('')}</nav></details></aside>
                        <div class="wd-cuerpo"><div class="wd-texto">${seguro(r.html)}</div></div>
                    </div>
                </article>`;
            return;
        }
        titulo('Reglas');
        const grupos = new Map();
        lista.forEach((x) => { if (!grupos.has(x.grupo)) grupos.set(x.grupo, []); grupos.get(x.grupo).push(x); });
        $vista.innerHTML = `${migas([['Reglas']])}${cabecera(CAT.reglas)}<div class="wd-reglas">${[...grupos].map(([g, xs]) => `<section class="wd-grupo">
            <h3>${esc(g)}</h3><ul>${xs.map((x) => `<li><a href="#/reglas/${esc(x.id)}">${esc(x.n)}</a>${esOpcional('reglas', x.id) ? ` ${OPCIONAL}` : ''}</li>`).join('')}</ul></section>`).join('')}</div>${extrasPrivadas('reglas')}`;
    }

    /* -------------------------------------------------------------- varios */
    // Varios: las fichas de la biblioteca de esta categoría, ordenadas por tema (antes estaban
    // solo en «Biblioteca del gremio»). Sin sesión se ve el índice de la wiki, como siempre.
    const TEMAS_VARIOS = [
        ['Compañeros', (id) => /^sidekick|^survivors$/.test(id)],
        ['Dones y bendiciones', (id) => /blessings|charms|gifts|boons/.test(id)],
        ['Variantes del explorador', (id) => id.startsWith('ranger-')],
        ['Multisubclases (UA)', (id) => id.startsWith('multisubclass-')],
        ['Reglas y equipo', () => true],
    ];
    async function vistaVarios() {
        pestañas('varios'); titulo('Varios');
        const d = await cargar('varios');
        const fichas = [...privadas.values()].filter((e) => e.cat === 'varios').sort((a, b) => orden.compare(a.n, b.n));
        if (!fichas.length) {
            $vista.innerHTML = `${migas([['Varios']])}${cabecera(CAT.varios)}${indice(d, 'Secciones', new Set(), 'varios') || ''}${extrasPrivadas('varios')}`;
            return;
        }
        const tema = (e) => TEMAS_VARIOS.find(([, f]) => f(e.id))[0];
        const enLista = new Set(fichas.map((e) => e.id));
        const sueltas = d.filter((x) => !x.id || !enLista.has(x.id)); // de la wiki, sin ficha todavía
        $vista.innerHTML = `${migas([['Varios']])}${cabecera(CAT.varios, `${fichas.length} fichas`)}
            <div class="wd-indice wd-varios">${TEMAS_VARIOS.map(([g]) => {
                const xs = fichas.filter((e) => tema(e) === g);
                return xs.length ? `<div class="wd-grupo"><h3>${esc(g)}</h3><ul>${xs.map((e) => `<li><a href="#/p/varios/${esc(e.id)}">${esc(e.n)}</a>${e.en && e.en !== e.n ? ` <small lang="en">${esc(e.en)}</small>` : ''}${boot.admin && !e.compartida ? ' · Solo DM' : ''}</li>`).join('')}</ul></div>` : '';
            }).join('')}</div>
            ${sueltas.length ? indice(sueltas, 'Más secciones', new Set(), 'varios') : ''}${extrasPrivadas('varios')}`;
    }

    /* -------------------------------------------------------------- biblioteca privada (solo admin) */
    async function api(accion, extra = {}) {
        const r = await fetch(boot.api, {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: accion, csrf: boot.csrf, ...extra }),
        });
        let d = null;
        try { d = await r.json(); } catch { /* respuesta no JSON */ }
        if (!d || !d.ok) throw new Error((d && d.error) || 'No pude conectar con el servidor.');
        return d;
    }
    const correcciones = {"rogue-phantom-ua": ["Pícaro: Phantom (versión para Ucrania) (UA)", "Pícaro: Fantasma (UA)"], "spell-haywire": ["\"Haywire\" (UA)", "Interferencia (UA)"], "spell-word-of-radiance": ["\"Radiance\" es una palabra que puede traducirse de varias maneras, dependiendo del contexto. Algunas opciones son: * **Luz radiante:** Esta opción enfatiza la in", "Palabra de resplandor"], "spell-gift-of-gab": ["Don de la oratoria. Habilidad para hablar con elocuencia. Facilidad para expresarse. Arte de la conversación", "Don de la palabra"], "spell-ego-whip": ["Ego Whip (Ucrania)", "Látigo del ego (UA)"], "spell-tashas-mind-whip": ["El \"Mind Whip\" de Tasha", "Latigazo mental de Tasha"], "spell-aganazzars-scorcher": ["El \"Scorcher\" de Aganazzar", "Abrasador de Aganazzar"], "spell-icingdeath-s-frost": ["Escarcha de Icingdeath (versión para usuarios avanzados)", "Escarcha de Icingdeath (UA)"], "spell-house-of-cards-ua": ["House of Cards (versión para usuarios en Argentina) (UA)", "Castillo de naipes (UA)"], "spell-snillocs-snowball-swarm": ["La \"Bandada de Bolas de Nieve\" de Snilloc", "Enjambre de bolas de nieve de Snilloc"], "spell-nathairs-mischief-ua": ["Las Travesuras de Nathair (versión para Ucrania) (UA)", "Travesuras de Nathair (UA)"], "spell-melfs-minute-meteors": ["Los \"Melf's Minute Meteors\"", "Meteoritos de Melf"], "spell-puppet": ["Marioneta (Ucrania)", "Marioneta (UA)"], "feat-acrobat": ["Acrobat (versión para usuarios de Windows)", "Acróbata (UA)"], "feat-knight-of-the-rose-ua": ["Caballero de la Rosa (versión para Ucrania) (UA)", "Caballero de la Rosa (UA)"], "feat-gourmand": ["Gourmand (Ucrania)", "Gourmet (UA)"], "feat-tower-of-iron-will": ["Torre de Voluntad de Hierro (versión para Ucrania)", "Torre de voluntad de hierro (UA)"], "wondrous-items-dawnbringer": ["\"Amanecer\" (puede referirse a una persona que trae el amanecer, o a algo relacionado con el amanecer)", "Portadora del Alba"], "wondrous-items-rhythm-makers-drum": ["\"Rhythm Maker's Drum\" (o \"La batería de Rhythm Maker\")", "Tambor del creador de ritmos"], "wondrous-items-two-birds-sling": ["Banda para el pelo \"Two-Birds\"", "Honda de dos pájaros"], "wondrous-items-alchemy-jug": ["Jarra \"Alchemy\"", "Jarra de alquimia"], "wondrous-items-alchemy-jug-blue": ["Jarra \"Alchemy\" (azul)", "Jarra de alquimia (azul)"], "wondrous-items-alchemy-jug-orange": ["Jarra \"Alchemy\" (naranja)", "Jarra de alquimia (naranja)"], "siege-equipment-boilerdrak": ["No puedo proporcionar una traducción sin contexto. \"Boilerdrak\" podría ser una palabra inventada, un nombre propio, o un término técnico. Para traducirlo correc", "Boilerdrak"], "lineage-hadozee-ua": ["Hadozee (Ucrania) (UA)", "Hadozee (UA)"], "lineage-kender-ua-revised": ["Kender (versión revisada, Ucrania)", "Kender (UA revisada)"], "lineage-revenant-ua": ["Revenant (Ucrania) (UA)", "Renacido (UA)"], "lineage-viashino-ua": ["Viashino (Ucrania) (UA)", "Viashino (UA)"], "background-urchin": ["Antecedentes: \"Urchin\" (esta palabra puede tener diferentes significados dependiendo del contexto, por lo que se requiere más información para una traducción pr", "Niño de la calle"]};
    // Nombres visibles revisados a mano (el id y la ruta no cambian). Trasfondos: sin el prefijo
    // «Antecedentes:» o «Contexto:» que dejó la traducción, y los nombres que quedaron sin traducir o
    // mal traducidos (Courtier no es «Agente de colocación»: es «Cortesano»).
    const NOMBRE_FICHA = {
        'background-sage': 'Sabio', 'background-courtier': 'Cortesano', 'background-initiate': 'Iniciado', 'background-outlander': 'Forastero',
        'background-fisher': 'Pescador', 'background-vizier': 'Visir', 'background-gambler': 'Apostador',
        'background-sword-coast-heroic-chronicle': 'Crónica heroica de la Costa de la Espada', 'background-wildemount-heroic-chronicle': 'Crónica heroica de Wildemount',
        'background-optional-features': 'Rasgos de trasfondo opcionales',
        'wondrous-items': 'Objetos maravillosos',
        'lineage-half-elf': 'Semielfo', 'lineage-half-orc': 'Semiorco', 'lineage-warforged': 'Forjado', 'lineage-goblin': 'Goblin',
        'lineage-simic-hybrid': 'Híbrido simic', 'lineage-yuan-ti': 'Yuan-ti', 'lineage-giff-ua': 'Giff (UA)', 'lineage-kender-ua': 'Kender (UA)',
        'lineage-owlfolk-ua': 'Pueblo búho (UA)', 'lineage-rabbitfolk-ua': 'Pueblo conejo (UA)', 'lineage-grung': 'Grung', 'lineage-locathah': 'Locathah',
        'lineage-owlin': 'Owlin', 'lineage-verdan': 'Verdan', 'lineage-reborn': 'Renacido', 'lineage-custom': 'Linaje personalizado', 'lineage': 'Linajes: reglas generales',
        'lineage-autognome': 'Autognomo', 'lineage-autognome-ua': 'Autognomo (UA)',
    };
    const sinPrefijo = (cat, n) => (cat === 'trasfondos' ? String(n || '').replace(/^\s*(antecedentes?|contexto|trasfondos?|background)\s*:\s*/i, '') : n);
    function corregir(e) {
        if (!e) return e;
        const par = correcciones[e.id];
        let n = par && e.n === par[0] ? par[1] : e.n;
        n = NOMBRE_FICHA[e.id] || sinPrefijo(e.cat, n);
        const en = sinPrefijo(e.cat, e.en);
        return n === e.n && en === e.en ? e : { ...e, n, en };
    }
    let listaCargada = null;
    function cargarPrivadas(forzar = false) {
        if (!boot.lector) return Promise.resolve();
        if (!listaCargada || forzar) {
            listaCargada = api('lista').then((d) => {
                privadas.clear();
                d.entradas.map(corregir).forEach((e) => privadas.set(`${e.cat}/${e.id}`, e));
            }).catch((e) => { listaCargada = null; console.error(e); });
        }
        return listaCargada;
    }
    // Gemela en la biblioteca de una entrada del SRD (mismo nombre en inglés): se enlaza desde el SRD.
    const clavEn = (t) => ancla(String(t || '').replace(/^background:\s*/i, ''));
    function gemelaBiblioteca(cat, en) {
        if (!boot.lector || !en) return null;
        const k = clavEn(en);
        return [...privadas.values()].find((e) => e.cat === cat && clavEn(e.en) === k) || null;
    }
    function enlaceGemela(cat, en, id = '') {
        const g = id ? privadas.get(`${cat}/${id}`) : gemelaBiblioteca(cat, en);
        return g ? `<p class="wd-gemela"><a href="#/p/${cat}/${esc(g.id)}">Ver la ficha ampliada ›</a></p>` : '';
    }
    function extrasPrivadas(cat) {
        return boot.admin ? `<p><a class="wd-btn" href="#/nueva/${cat}">+ Nueva entrada</a></p>` : '';
    }

    // Formato sencillo para los textos que pega el admin. Todo se escapa primero.
    function formato(texto) {
        // Enlaces [texto](dirección): a la wiki se convierten en su ficha de Bonfyr (el id de cada ficha
        // es la dirección de la wiki: «spell:fireball» → «spell-fireball»); si no hay ficha, solo texto.
        const enlace = (m, txt, url) => {
            const w = /^https?:\/\/dnd5e\.wikidot\.com\/(.+?)\/?$/.exec(url.replace(/&amp;/g, '&'));
            const id = w ? w[1].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : '';
            const p = id && CATS.map((c) => privadas.get(`${c.id}/${id}`)).find(Boolean);
            return p ? `<a href="#/p/${p.cat}/${esc(p.id)}">${txt}</a>` : txt;
        };
        const inline = (t) => esc(t)
            .replace(/\s?\[\]\((?:https?:)?[^)\s]*\)/g, '') // enlace sin texto (el traductor lo dejó vacío): no se muestra
            .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, enlace)
            .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
            .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>')
            .replace(/\b(\d+d\d+(?:\s*[+-]\s*\d+)?)\b/g, (m) => `<span class="wd-dado" data-tirada="${m.replace(/\s+/g, '')}">${m}</span>`);
        const lineas = String(texto || '').split('\n');
        const out = [];
        let i = 0;
        while (i < lineas.length) {
            const l = lineas[i];
            if (!l.trim()) { i++; continue; }
            let m;
            if ((m = /^(#{1,3})\s+(.*)$/.exec(l))) { const n = m[1].length + 1; out.push(`<h${n}>${inline(m[2])}</h${n}>`); i++; continue; }
            if (/^\s*\|/.test(l)) {
                const filas = [];
                while (i < lineas.length && /^\s*\|/.test(lineas[i])) { filas.push(lineas[i]); i++; }
                const celdas = (f) => f.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
                const datos = filas.filter((f) => !/^\s*\|[\s:|-]+\|?\s*$/.test(f)).map(celdas);
                const [cab, ...resto] = datos;
                out.push(`<div class="wd-tabla"><table><thead><tr>${cab.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${resto.map((f) => `<tr>${f.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
                continue;
            }
            if (/^\s*[-•*]\s+/.test(l)) {
                const items = [];
                while (i < lineas.length && /^\s*[-•*]\s+/.test(lineas[i])) { items.push(lineas[i].replace(/^\s*[-•*]\s+/, '')); i++; }
                out.push(`<ul>${items.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`);
                continue;
            }
            const par = [];
            while (i < lineas.length && lineas[i].trim() && !/^(#{1,3}\s|\s*\||\s*[-•*]\s)/.test(lineas[i])) { par.push(lineas[i]); i++; }
            // Un párrafo largo todo en negrita es la entradilla del texto: se lee mejor en cursiva.
            const lead = par.length === 1 && /^\*\*[^*]{90,}\*\*$/.test(par[0].trim());
            out.push(lead ? `<p class="wd-entradilla">${inline(par[0].trim().slice(2, -2))}</p>` : `<p>${par.map(inline).join('<br>')}</p>`);
        }
        return out.join('');
    }

    const orden = new Intl.Collator('es',{numeric:true,sensitivity:'base'});
    const rarezas = ['Común','Poco común','Raro','Muy raro','Legendario','Artefacto','Único'];
    function grupoFicha(e) {
        const g = (e.grupo || '').trim().replace(/\.$/,'');
        if (e.cat === 'clases') return g || e.n;
        if (e.cat === 'conjuros') return /^(Truco|Nivel [1-9])$/.test(g) ? g : 'Listas de conjuros';
        if (e.cat === 'objetos' && g === 'Comunes') return 'Común';
        return g && g !== '???' ? g : 'Otros';
    }
    function prioridad(cat,g) {
        if (cat === 'conjuros') return g === 'Truco' ? 0 : g.startsWith('Nivel ') ? Number(g.slice(6)) : 20;
        if (cat === 'objetos' && rarezas.includes(g)) return rarezas.indexOf(g);
        return g === 'Otros' ? 100 : 30;
    }

    async function vistaBiblioteca(elegida) {
        pestañas('biblioteca'); titulo(BIBLIO.n);
        if (!boot.lector) return error('Inicia sesión para consultar la biblioteca.');
        if (!listaCargada) return error('No se pudo cargar la biblioteca. Vuelve a iniciar sesión.');
        if (elegida === 'varios') { location.replace('#/varios'); return; }
        const xs = [...privadas.values()].filter((e) => e.cat !== 'varios');
        const cats = CATS.filter(c=>xs.some(e=>e.cat===c.id));
        const cat = cats.find(c=>c.id===elegida)?.id || cats[0]?.id || 'conjuros';
        const filas = xs.filter(e=>e.cat===cat).sort((a,b)=>orden.compare(a.n,b.n));
        const grupos = [...new Set(filas.map(grupoFicha))].sort((a,b)=>prioridad(cat,a)-prioridad(cat,b)||orden.compare(a,b));
        $vista.innerHTML = migas([[BIBLIO.n]]) + cabecera(BIBLIO, xs.length.toLocaleString('es-CL')+' fichas · Elige una categoría') + `
            <div class="wd-chips" role="group" aria-label="Categorías de la biblioteca">${cats.map(c=>`<button type="button" data-cat="${c.id}" aria-pressed="${cat===c.id}">${esc(c.n)} <small>${xs.filter(e=>e.cat===c.id).length}</small></button>`).join('')}</div>
            <div class="wd-barra"><div class="wd-filtros">${campoNombre('g-busca','','Buscar en la categoría','Nombre en español, inglés o libro…')}
            <label class="wd-sel" style="max-width:100%"><select style="min-width:0" aria-label="Grupo" id="g-grupo">${opciones(grupos,'','Todos los grupos')}</select></label>
            ${boot.admin ? `<a class="wd-btn" href="#/nueva/${cat}">+ Nueva entrada</a>` : ''}</div></div>
            <div id="g-lista"></div>`;
        $vista.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>location.hash='#/biblioteca/'+b.dataset.cat);
        const q = document.getElementById('g-busca'), sel = document.getElementById('g-grupo');
        function pintar(){
            const t=norm(q.value.trim());
            const lista=filas.filter(e=>(!sel.value || grupoFicha(e)===sel.value) && norm([e.n,e.en,e.libro,e.grupo].join(' ')).includes(t));
            document.getElementById('g-lista').innerHTML=grupos.map(g=>{
                const items=lista.filter(e=>grupoFicha(e)===g);
                if(!items.length)return '';
                return `<section class="wd-grupo"><h3>${esc(g)} · ${items.length}</h3><ul>${items.map(e=>`<li><a href="#/p/${cat}/${esc(e.id)}">${esc(e.n)}</a> ${e.en && e.en!==e.n ? `<small>${esc(e.en)}</small>` : ''}${boot.admin&&!e.compartida?' · Solo DM':''}</li>`).join('')}</ul></section>`;
            }).join('') || '<p class="wd-vacio">Sin resultados en esta categoría.</p>';
        }
        q.oninput=sel.onchange=pintar; pintar();
    }

    // Busca la entrada del índice de la wiki para «cat/id» (carga la categoría si hace falta).
    async function buscarRef(cat, id) {
        if (refIndice.has(`${cat}/${id}`)) return refIndice.get(`${cat}/${id}`);
        const d = await cargar(cat).catch(() => null);
        if (!d) return null;
        const listas = cat === 'clases' ? d.srd.flatMap((c) => c.otras).concat(d.fuera.flatMap((c) => c.otras))
            : cat === 'varios' ? d : (d.indice || []).concat(d.raciales || []);
        listas.forEach((x) => { if (x.id) refIndice.set(`${cat}/${x.id}`, x); });
        return refIndice.get(`${cat}/${id}`) || null;
    }

    // De dónde cuelga una ficha de la biblioteca: una subclase vuelve a su clase.
    async function padreDeFicha(cat, id) {
        if (cat !== 'clases') return null;
        const d = await cargar('clases').catch(() => null);
        if (!d) return null;
        const todas = [...d.srd, ...d.fuera];
        // Ficha de un rasgo (Infusiones, Maldiciones de sangre…): vuelve a ese rasgo de su clase.
        if (FICHA_DE_RASGO[id]) {
            const c = d.fuera.find((x) => id.startsWith(`${idFuera(x)}-`));
            if (c) {
                const volver = `#/clases/${idFuera(c)}/r-${ancla(FICHA_DE_RASGO[id])}`;
                return { clase: null, rasgoDe: c, volver, migas: [['Clases', '#/clases'], [c.n, volver]] };
            }
        }
        const c = todas.find((x) => (x.otras || []).some((o) => o.id === id && !NO_SUBCLASE.has(id))) || todas.find((x) => subclasesExtra(x).some((o) => o.id === id));
        if (!c) return null;
        const esSrd = d.srd.includes(c);
        const volver = `#/clases/${esSrd ? c.id : idFuera(c)}/otras-subclases`;
        const srd = esSrd && c.subclase_srd ? { id: 'srd', n: c.subclase_srd } : null;
        return { clase: c, srd, volver, migas: [['Clases', '#/clases'], [c.n, volver]] };
    }

    // Migas de una ficha sin clase: su categoría. La ficha de la biblioteca de una clase del SRD
    // (Warlock…) cuelga de esa clase; la de una clase de la biblioteca (Escriba rúnico), de Clases.
    async function migasDeFicha(cat, e) {
        if (cat === 'varios') return [['Varios', '#/varios']];
        if (cat === 'objetos' && e && esEquipo(e.id)) {
            const p = EQUIPO.find((x) => e.id !== x && e.id.startsWith(`${x}-`));
            const fp = p && fichaDe('objetos', p);
            return [['Equipamiento', '#/equipo'], ...(fp ? [[fp.n, `#/p/objetos/${p}`]] : [])];
        }
        if (cat === 'clases' && e) {
            const d = await cargar('clases').catch(() => null);
            const c = d && d.srd.find((x) => clavEn(x.en) === clavEn(e.en));
            if (c) return [['Clases', '#/clases'], [c.n, `#/clases/${c.id}`]];
        }
        return [[CAT[cat].n, `#/${cat}`]];
    }
    // Línea de cabecera de una ficha bajo llave (Místico): el candado se ve siempre.
    function llaveDeFicha(cat, id) {
        const k = cat === 'clases' && Object.keys(LLAVES).find((x) => id === x || String(id).startsWith(`${x}-`));
        if (!k) return '';
        return `${CANDADO} Bajo llave${boot.admin ? ' · los jugadores necesitan tu permiso' : ' · tienes permiso del DM'} · `;
    }
    // Páginas índice (Objetos maravillosos, Venenos, Equipo de asedio…): cada nombre de su lista o
    // tabla abre la ficha propia del objeto («wondrous-items-alchemy-jug»). Se reconoce por el texto
    // original (inglés), que tiene las mismas filas en el mismo orden que el traducido.
    function enlazarHijas(art, cat, id) {
        if (!art) return;
        const clave = (t) => norm(t).replace(/[^a-z0-9]+/g, ' ').trim();
        const hijas = new Map([...privadas.values()].filter((h) => h.cat === cat && h.id.startsWith(`${id}-`)).map((h) => [clave(h.en), h]));
        if (!hijas.size) return;
        const es = art.querySelector(':scope > .wd-texto'), en = art.querySelector('.wd-original .wd-texto');
        if (!es || !en) return;
        const pares = (sel) => { const a = [...es.querySelectorAll(sel)], b = [...en.querySelectorAll(sel)]; return a.length === b.length ? a.map((x, i) => [x, b[i]]) : []; };
        const enlazar = (dest, orig) => {
            const h = hijas.get(clave(orig.textContent)) || hijas.get(clave(orig.textContent.replace(/\s*\([^)]*\)\s*$/, '')));
            if (!h || dest.querySelector('a')) return;
            const a = document.createElement('a');
            a.href = `#/p/${cat}/${h.id}`;
            a.append(...dest.childNodes);
            dest.append(a);
        };
        pares('li').forEach(([d, o]) => enlazar(d, o));
        pares('tbody tr').forEach(([d, o]) => { if (d.cells[0] && o.cells[0]) enlazar(d.cells[0], o.cells[0]); });
    }
    // Aviso para leer la biblioteca sin sesión: lleva a iniciar sesión y vuelve a esta misma página.
    function avisoSesion(texto = 'Esta ficha se lee con tu cuenta de Bonfyr.') {
        const volver = encodeURIComponent(location.pathname + location.hash);
        return `<p class="wd-nota wd-aviso-sesion">${esc(texto)}
            <a class="wd-btn" href="../login.php?next=${volver}">Iniciar sesión</a></p>`;
    }
    // Página de una ficha que no se puede leer ahora (sin sesión, o no compartida): su nombre y el motivo.
    async function fichaNoLegible(cat, id, motivo) {
        pestañas(cat);
        const ref = await buscarRef(cat, id);
        const nombre = ref ? ref.n : id;
        titulo(nombre);
        const padre = await padreDeFicha(cat, id);
        const volver = padre ? padre.migas : [[CAT[cat].n, '#/' + cat]];
        $vista.innerHTML = `${migas([...volver, [nombre]])}<article class="wd-ficha">${cabFicha(cat, nombre, ref && ref.en !== nombre ? ref.en : '')}${motivo}
            <nav class="wd-sub-pie" aria-label="Volver"><a class="wd-btn wd-sub-volver" href="${esc(volver[volver.length - 1][1])}"><span aria-hidden="true">‹</span> Volver a ${esc(volver[volver.length - 1][0])}</a></nav></article>`;
    }
    async function vistaPrivada(cat, id, editar) {
        if (!CAT[cat]) return error('Categoría no válida.');
        if (!boot.lector || (!boot.admin && (editar || !id))) {
            if (!id || editar) return error('Esta sección es solo para el administrador.');
            return fichaNoLegible(cat, id, avisoSesion());
        }
        // Las razas se leen en su página de raza (con subrazas y variantes); las reglas de linaje, aquí.
        if (cat === 'razas' && id && !editar && !REGLAS_RAZA.has(claveRaza(id))) { location.replace(`#/razas/${id}`); return; }
        pestañas(cat === 'objetos' && id && esEquipo(id) ? 'equipo' : cat);
        const [ref, d] = await Promise.all([boot.admin && id ? buscarRef(cat, id) : null, id ? api('leer', { cat, id }).catch(() => ({ entrada: null })) : { entrada: null }]);
        const e = corregir(d.entrada);
        if (!e && !boot.admin) {
            const llave = cat === 'clases' && Object.keys(LLAVES).find((k) => id === k || id.startsWith(`${k}-`));
            return fichaNoLegible(cat, id, llave
                ? `<p class="wd-nota">${CANDADO} Esta ficha está bajo llave. <a href="#/clases/${llave}">Pide permiso al DM en la página de la clase</a>.</p>`
                : '<p class="wd-nota">Esta ficha no está disponible: no está en la biblioteca o el DM aún no la comparte.</p>');
        }
        const nombre = e ? e.n : ref ? ref.n : 'Nueva entrada';
        titulo(nombre);
        const padre = e && !editar ? await padreDeFicha(cat, e.id) : null;
        // La ficha cuelga de su categoría (Inicio › Razas y linajes › Aarakocra); una subclase, de su clase.
        const volver = padre ? padre.migas : await migasDeFicha(cat, e);
        if (e && !editar) {
            // Una subclase se titula sin el prefijo de su clase («Embaucador Arcano», no «Pícaro: …»).
            const nombreFicha = padre && padre.clase ? sinClase(e.n) : e.n;
            if (padre && padre.clase) titulo(`${nombreFicha} · ${padre.clase.n}`);
            const enFicha = padre && padre.clase ? sinClase(e.en) : e.en;
            const fuente = e.libro ? `Fuente: <cite>${esc(e.libro)}</cite>${e.pagina ? `, p. ${esc(e.pagina)}` : ''}` : 'Fuente sin indicar';
            // La línea «Fuente: …» del comienzo del texto repite la de la cabecera: no se muestra dos veces.
            const texto = e.libro ? e.traduccion.replace(/^((?:\s*\n)*(?:[^\n]*\n+){0,2}?)Fuente:[^\n]*\n*/, '$1') : e.traduccion;
            $vista.innerHTML = `${migas([...volver, [nombreFicha]])}
                <article class="wd-ficha">
                    ${cabFicha(cat, nombreFicha, enFicha, `${llaveDeFicha(cat, e.id)}${padre && padre.clase ? `Subclase de ${esc(padre.clase.n)} · ` : ''}${fuente}${boot.admin && !e.compartida ? ' · <span class="wd-tag">Solo DM</span>' : ''}`)}
                    ${texto.trim() ? `<div class="wd-texto">${formato(texto)}</div>` : '<p class="wd-vacio">Aún no hay traducción.</p>'}
                    ${e.original.trim() ? `<details class="wd-original"${e.traduccion.trim() ? '' : ' open'}><summary>Texto original (inglés)</summary><div class="wd-texto" lang="en">${formato(e.original)}</div></details>` : ''}
                    ${boot.admin && e.notas?.trim() ? `<aside class="wd-notas"><strong>Notas del DM</strong><div class="wd-texto">${formato(e.notas)}</div></aside>` : ''}
                    ${boot.admin ? `<footer class="wd-acciones"><button type="button" class="wd-btn" id="g-acceso">${e.compartida?'Ocultar a jugadores':'Compartir con jugadores'}</button><a class="wd-btn" href="#/p/${cat}/${esc(e.id)}/editar">Editar</a>
                        ${e.url || (ref && ref.url) ? enlaceOriginal(e.url || ref.url) : ''}
                        <button type="button" class="wd-btn wd-btn-peligro" id="wd-borrar">Mover a la papelera</button>
                        <small>Actualizada ${esc((e.actualizado || '').slice(0, 16).replace('T', ' '))}</small></footer>` : ''}
                    ${padre && padre.clase ? pieSubclase(padre.clase, padre.srd, e.id, padre.volver)
                        : `<nav class="wd-sub-pie" aria-label="Volver"><a class="wd-btn wd-sub-volver" href="${esc(volver[volver.length - 1][1])}"><span aria-hidden="true">‹</span> Volver a ${esc(volver[volver.length - 1][0])}</a></nav>`}
                </article>`;
            enlazarHijas($vista.querySelector('article.wd-ficha'), cat, e.id);
            if (!boot.admin) return;
            document.getElementById('g-acceso').onclick=async()=>{
                if(!confirm(e.compartida?'¿Ocultar esta ficha a los jugadores?':'¿Compartir esta ficha con jugadores? Las notas del DM quedan privadas.'))return;
                try {await api('acceso',{cat,id,modo:e.compartida?'retirar':'compartir'});await cargarPrivadas(true);await router();}catch(err){aviso(err.message);}
            };
            document.getElementById('wd-borrar').addEventListener('click', async () => {
                if (!confirm(`¿Mover «${e.n}» a la papelera? Se puede recuperar desde la carpeta wikidot/privado/_papelera/ del servidor.`)) return;
                try { await api('borrar', { cat, id: e.id }); await cargarPrivadas(true); location.hash = `#/${cat}`; } catch (err) { aviso(esc(err.message)); }
            });
            return;
        }
        const v = e || { n: ref ? ref.n : '', en: ref ? ref.en : '', grupo: ref ? ref.grupo : '', libro: '', pagina: '', original: '', traduccion: '', notas: '', url: ref ? ref.url : '' };
        $vista.innerHTML = `${migas([...volver, [e ? `Editar ${e.n}` : nombre]])}
            <form class="wd-ficha wd-editor" id="wd-form">
                ${cabFicha('biblioteca', e ? 'Editar entrada' : 'Nueva entrada', '', `${esc(CAT[cat].n)} · las notas son solo para el DM`)}
                ${ref && !e ? `<p class="wd-nota">Abre ${enlaceOriginal(ref.url, 'la página de la wiki')} como guía y copia aquí el texto de tu libro.</p>` : ''}
                <div class="wd-campos">
                    <label>Nombre (español)<input name="n" required maxlength="160" value="${esc(v.n)}"></label>
                    <label>Nombre original<input name="en" maxlength="160" value="${esc(v.en)}"></label>
                    <label>Grupo<input name="grupo" maxlength="80" value="${esc(v.grupo)}" placeholder="Ej.: Publicadas, Xanathar…"></label>
                    <label>Libro<input name="libro" maxlength="120" value="${esc(v.libro)}" placeholder="Ej.: Xanathar's Guide to Everything"></label>
                    <label class="wd-corto">Página<input name="pagina" maxlength="20" value="${esc(v.pagina)}"></label>
                </div>
                <label class="wd-area">Texto original (de tu libro)<textarea name="original" rows="10">${esc(v.original)}</textarea></label>
                <label class="wd-area">Traducción<textarea name="traduccion" rows="14">${esc(v.traduccion)}</textarea></label>
                <label class="wd-area">Notas del DM<textarea name="notas" rows="3">${esc(v.notas)}</textarea></label>
                <p class="wd-nota">Formato: <code>**negrita**</code>, <code>*cursiva*</code>, <code># Título</code>, líneas con <code>- </code> para listas y filas con <code>|</code> para tablas. Los dados como 2d6+3 se pueden tirar con un clic.</p>
                <details class="wd-original"><summary>Vista previa de la traducción</summary><div class="wd-texto" id="wd-previa"></div></details>
                <footer class="wd-acciones"><button class="wd-btn wd-btn-oro" type="submit">Guardar</button>
                    <a class="wd-btn" href="${e ? `#/p/${cat}/${esc(e.id)}` : '#/' + cat}">Cancelar</a><span id="wd-estado" class="wd-nota"></span></footer>
            </form>`;
        const form = document.getElementById('wd-form');
        const previa = () => { const el = document.getElementById('wd-previa'); el.innerHTML = formato(form.traduccion.value); prepararDados(el); };
        form.traduccion.addEventListener('input', previa); previa();
        form.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const boton = form.querySelector('[type="submit"]');
            boton.disabled = true;
            document.getElementById('wd-estado').textContent = 'Guardando…';
            const entrada = Object.fromEntries(['n', 'en', 'grupo', 'libro', 'pagina', 'original', 'traduccion', 'notas'].map((k) => [k, form[k].value]));
            entrada.url = v.url || '';
            try {
                const r = await api('guardar', { cat, id: e ? e.id : (id || ''), entrada });
                await cargarPrivadas(true);
                location.hash = `#/p/${cat}/${r.entrada.id}`;
            } catch (err) {
                document.getElementById('wd-estado').textContent = err.message;
                boton.disabled = false;
            }
        });
    }

    /* -------------------------------------------------------------- búsqueda global */
    const BUSCABLES = ['conjuros', 'objetos', 'monstruos', 'reglas', 'clases', 'razas', 'trasfondos', 'dotes'];
    async function vistaBuscar(texto) {
        pestañas('');
        titulo('Buscar');
        const t = norm(texto.trim());
        const cab = `${migas([[`Buscar «${texto.trim()}»`]])}${cabecera({ n: 'Buscar en el compendio' }, texto.trim() ? `Resultados para «${texto.trim()}»` : '', '')}`;
        if (t.length < 2) { $vista.innerHTML = `${cab}<p class="wd-vacio">Escribe al menos dos letras.</p>`; return; }
        const [idx, ...datos] = await Promise.all(['indice', ...BUSCABLES].map((c) => cargar(c).catch(() => null)));
        // Motor del buscador rápido (consulta.js): palabras en cualquier orden, errores de tipeo,
        // nombres en inglés y la línea de tipo. Si no está, la búsqueda simple de siempre.
        let motor = null;
        if (window.FavorConsulta && typeof window.FavorConsulta.buscar === 'function') {
            try { motor = await window.FavorConsulta.buscar(texto); } catch { motor = null; }
        }
        const res = [];
        if (motor) {
            motor.filter((f) => f.tipo === 'e').forEach((f, k) => {
                const i = BUSCABLES.indexOf(f.cat);
                const x = i >= 0 && datos[i] ? entradas(f.cat, datos[i]).find((e) => e.id === f.id) : null;
                if (x) res.push({ cat: f.cat, x, p: k / 1000 });
            });
        }
        BUSCABLES.forEach((cat, i) => {
            const d = datos[i]; if (!d) return;
            if (!motor) entradas(cat, d).forEach((x) => {
                const n = norm(x.n), en = norm(x.en);
                const p = n === t ? 0 : n.startsWith(t) ? 1 : n.includes(t) || en.includes(t) ? 2 : -1;
                if (p >= 0) res.push({ cat, x, p });
            });
            // Índice externo (solo nombres)
            const extra = cat === 'clases' ? d.srd.flatMap((c) => c.otras).concat(d.fuera.filter((c) => boot.admin || !bajoLlave(c)).flatMap((c) => c.otras)) : (d.indice || []).concat(d.raciales || []);
            extra.forEach((x) => { if(privadas.has(cat+"/"+x.id))return; if (norm(x.n).includes(t) || norm(x.en).includes(t)) res.push({ cat, x, p: 3, ext: true }); });
        });
        const oficiales = new Set(res.filter((r) => !r.ext).map((r) => `${r.cat}/${clavEn(r.x.en)}`));
        privadas.forEach((e) => { if ((norm(e.n).includes(t) || norm(e.en).includes(t)) && !oficiales.has(`${e.cat}/${clavEn(e.en)}`)) res.push({ cat: e.cat, x: e, p: 1, priv: true }); });
        res.sort((a, b) => a.p - b.p || (motor ? 0 : a.x.n.localeCompare(b.x.n, 'es')));
        // Encabezados dentro de los textos (reglas, rasgos de clase, rasgos de monstruos…).
        const titulos = motor ? motor.filter((f) => f.tipo === 'h').map((f) => [f.cat, f.id, f.marca, f.t, f.d])
            : ((idx && idx.h) || []).filter((h) => norm(h[3]).includes(t))
                .sort((a, b) => (norm(b[3]).startsWith(t) - norm(a[3]).startsWith(t)) || a[3].length - b[3].length || a[3].localeCompare(b[3], 'es'));
        const enTextos = titulos.length ? `<h2 class="wd-subt">En los textos <small>${titulos.length}${titulos.length > 60 ? ' (se muestran 60)' : ''}</small></h2>
            <ul class="wd-resultados">${titulos.slice(0, 60).map(([cat, id, a, tit, padre]) => `<li><a href="#/${cat}/${esc(id)}/${esc(a)}">${esc(tit)}</a>
                <span class="wd-tag">${esc(CAT[cat] ? CAT[cat].n : cat)}</span>${esOpcional(cat, id) || /^variante\b/i.test(tit) ? ` ${OPCIONAL}` : ''} <small>en ${esc(padre)}</small></li>`).join('')}</ul>` : '';
        // Resultados agrupados por categoría (Conjuro, Clase, Subclase, Raza…), con filtros y acceso
        // directo a cada ficha. Sin divisiones por procedencia: cada nombre sale una vez.
        const dc = datos[BUSCABLES.indexOf('clases')];
        const clasesIds = new Set(dc ? [...dc.srd.map((c) => c.id), ...dc.fuera.map(idFuera), ...clasesBiblioteca(dc).map(idFuera)] : []);
        const grupoDe = ({ cat, x, ext, priv }) => {
            if (cat === 'clases') return (priv && !clasesIds.has(x.id) && !FICHA_DE_RASGO[x.id]) || ext ? 'Subclases' : 'Clases';
            if (cat === 'objetos' && (priv || ext) && esEquipo(x.id)) return 'Equipamiento';
            return CAT[cat].n;
        };
        const hrefDe = ({ cat, x, ext, priv }) => (priv ? (cat === 'razas' ? `#/razas/${x.id}` : `#/p/${cat}/${x.id}`) : ext ? fichaLocal(cat, x.id) : `#/${cat}/${x.id}`);
        const detalle = ({ x }) => [x.nivel !== undefined ? NIVEL(x.nivel) : x.meta && x.meta.nivel !== undefined ? NIVEL(x.meta.nivel) : '',
            x.escuela || (x.meta && x.meta.escuela) || '', x.rareza || (x.meta && x.meta.rareza) || '', x.vd !== undefined ? `VD ${x.vd} · ${x.tipo}` : ''].filter(Boolean).join(' · ');
        const vistos = new Set();
        const filas = res.filter((r) => r.x.id && !(r.ext && !r.x.id)).map((r) => ({ ...r, g: grupoDe(r), href: hrefDe(r) }))
            .filter((r) => { const k = `${r.g}/${clavEn(r.x.en) || norm(r.x.n)}`; if (vistos.has(k)) return false; vistos.add(k); return true; });
        const ORDEN_G = ['Conjuros', 'Clases', 'Subclases', 'Razas y linajes', 'Trasfondos', 'Dotes', 'Objetos mágicos', 'Equipamiento', 'Bestiario', 'Reglas', 'Varios'];
        const grupos = [...new Set(filas.map((r) => r.g))].sort((a, b) => ORDEN_G.indexOf(a) - ORDEN_G.indexOf(b));
        const SING = { Conjuros: 'Conjuro', Clases: 'Clase', Subclases: 'Subclase', 'Razas y linajes': 'Raza', Trasfondos: 'Trasfondo', Dotes: 'Dote', 'Objetos mágicos': 'Objeto mágico', Equipamiento: 'Equipamiento', Bestiario: 'Monstruo', Reglas: 'Regla', Varios: 'Varios' };
        $vista.innerHTML = `${cab}
            ${filas.length ? `<p class="wd-cuenta"><strong>${filas.length}</strong> ${filas.length === 1 ? 'resultado' : 'resultados'}</p>
            ${grupos.length > 1 ? `<div class="wd-chips" role="group" aria-label="Filtrar por categoría"><button type="button" class="wd-chip" data-bg="" aria-pressed="true">Todo</button>${grupos.map((g) => `<button type="button" class="wd-chip" data-bg="${esc(g)}" aria-pressed="false">${esc(g)} <small>${filas.filter((r) => r.g === g).length}</small></button>`).join('')}</div>` : ''}
            <div id="wd-bres">${grupos.map((g) => { const xs = filas.filter((r) => r.g === g); return `<section class="wd-bgrupo" data-bg="${esc(g)}"><h2 class="wd-subt wd-subt-sec">${esc(g)} <small>${xs.length}</small></h2>
                <ul class="wd-resultados">${xs.map((r, k) => `<li${k >= 8 ? ' class="wd-bmas" hidden' : ''}><a href="${esc(r.href)}">${esc(r.x.n)}</a>${r.x.en && norm(r.x.en) !== norm(r.x.n) ? ` <small lang="en">${esc(r.x.en)}</small>` : ''}
                    <span class="wd-tag">${esc(SING[g] || g)}</span>${r.priv && llaveDeFicha(r.cat, r.x.id) ? CANDADO : ''}${esOpcional(r.cat, r.x.id) ? ` ${OPCIONAL}` : ''}${detalle(r) ? ` <small>${esc(detalle(r))}</small>` : ''}</li>`).join('')}</ul>
                ${xs.length > 8 ? `<p><button type="button" class="wd-btn" data-vertodo="${esc(g)}">Ver los ${xs.length}</button></p>` : ''}</section>`; }).join('')}</div>`
                : (enTextos ? '' : '<div class="wd-vacio"><p>Sin resultados. Prueba con otra palabra, con el nombre en inglés o abre una categoría desde la barra de arriba.</p></div>')}
            ${enTextos}`;
        const elegir = (g) => {
            $vista.querySelectorAll('.wd-chip[data-bg]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.bg === g)));
            $vista.querySelectorAll('.wd-bgrupo').forEach((sec) => {
                sec.hidden = Boolean(g) && sec.dataset.bg !== g;
                sec.querySelectorAll('.wd-bmas').forEach((li) => { li.hidden = !g; });
                const bt = sec.querySelector('[data-vertodo]'); if (bt) bt.hidden = Boolean(g);
            });
        };
        $vista.querySelectorAll('.wd-chip[data-bg]').forEach((b) => b.addEventListener('click', () => elegir(b.dataset.bg)));
        $vista.querySelectorAll('[data-vertodo]').forEach((b) => b.addEventListener('click', () => elegir(b.dataset.vertodo)));
    }

    /* -------------------------------------------------------------- dados */
    function tirar(expr) {
        const partes = expr.replace(/-/g, '+-').split('+').filter(Boolean);
        let total = 0; const detalle = [];
        for (const p of partes) {
            const m = /^(-?)(\d*)d(\d+)$/i.exec(p);
            if (m) {
                const n = Math.min(parseInt(m[2] || '1', 10), 100), caras = parseInt(m[3], 10);
                const tiradas = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * caras));
                const s = tiradas.reduce((a, b) => a + b, 0) * (m[1] ? -1 : 1);
                total += s; detalle.push(`[${tiradas.join(', ')}]`);
            } else if (/^-?\d+$/.test(p)) { total += parseInt(p, 10); detalle.push(p); } else return null;
        }
        return { total, detalle: detalle.join(' + ') };
    }
    let toastT = 0;
    // Aviso al pie (resultado de una tirada o un error): se cierra solo o con la ✕.
    function aviso(html, dado = false) {
        $toast.innerHTML = `${dado ? ico('d20', 'wd-toast-ico') : ''}<span class="wd-toast-txt">${html}</span>
            <button type="button" class="wd-toast-x" aria-label="Cerrar el aviso">×</button>`;
        $toast.hidden = false;
        clearTimeout(toastT); toastT = setTimeout(() => { $toast.hidden = true; }, 4200);
    }
    $toast.addEventListener('click', (e) => { if (e.target.closest('.wd-toast-x')) { clearTimeout(toastT); $toast.hidden = true; } });
    function tirarDado(d) {
        const r = tirar(d.dataset.tirada || '');
        if (r) aviso(`<strong>${esc(d.dataset.tirada)}</strong> → ${esc(r.detalle)} = <b>${r.total}</b>`, true);
    }
    $vista.addEventListener('click', (e) => {
        const d = e.target.closest('.wd-dado');
        if (d) tirarDado(d);
    });
    // Los dados también se tiran con el teclado (Intro o Espacio).
    $vista.addEventListener('keydown', (e) => {
        const d = e.target.closest && e.target.closest('.wd-dado');
        if (!d || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        tirarDado(d);
    });
    // Tras pintar una vista: dados enfocables y con nombre accesible.
    function prepararDados(raiz) {
        raiz.querySelectorAll('.wd-dado:not([tabindex])').forEach((d) => {
            d.tabIndex = 0;
            d.setAttribute('role', 'button');
            d.setAttribute('aria-label', `Tirar ${d.dataset.tirada || d.textContent}`);
        });
    }

    /* -------------------------------------------------------------- router */
    let buscarT = 0;
    $q.addEventListener('input', () => {
        clearTimeout(buscarT);
        buscarT = setTimeout(() => {
            const v = $q.value.trim();
            if (v) location.hash = '#/buscar/' + encodeURIComponent(v);
            else if (location.hash.startsWith('#/buscar')) location.hash = '#/';
        }, 250);
    });

    // Salta a un ancla del artículo (#/reglas/combate/h-agarre) y la resalta un momento.
    function irAncla(marca) {
        const el = marca ? document.getElementById(marca) : null;
        if (!el || !$vista.contains(el)) return false;
        const desp = el.closest('details.wd-desp');
        if (desp) desp.open = true; // subraza o versión plegada: se abre al llegar a ella
        el.scrollIntoView({ block: 'start' });
        if (espia) espia.pedir(marca); // el índice lateral marca lo pedido, aunque la página no baje más
        el.classList.remove('wd-resalte');
        void el.offsetWidth; // reinicia la animación
        el.classList.add('wd-resalte');
        return true;
    }
    // Encabezados de los textos con id estable («h-» + texto sin tildes), igual que herramientas/indice.py.
    function anclarTitulos(raiz) {
        const usadas = new Set();
        raiz.querySelectorAll('.wd-texto h2, .wd-texto h3, .wd-texto h4, .wd-texto h5').forEach((h) => {
            const base = `h-${ancla(h.textContent)}`;
            let a = base;
            for (let k = 2; usadas.has(a); k++) a = `${base}-${k}`;
            usadas.add(a);
            if (!h.id) h.id = a;
        });
    }

    // Reglas opcionales dentro de los textos: «Variante: …» (títulos, también las variantes de los
    // monstruos) y las frases que empiezan con «Opcionalmente». Va después de anclarTitulos.
    function marcarOpcionales(raiz) {
        raiz.querySelectorAll('.wd-texto h2, .wd-texto h3, .wd-texto h4, .wd-texto h5, .wd-texto h6, .wd-mon-variante > h3').forEach((h) => {
            if (/^variante\b/i.test(h.textContent.trim()) && !h.querySelector('.wd-opcional')) h.insertAdjacentHTML('beforeend', ` ${OPCIONAL}`);
        });
        const paso = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
            acceptNode: (n) => (/\bOpcionalmente\b/.test(n.nodeValue) && n.parentElement.closest('.wd-texto') && !n.parentElement.closest('.wd-opcional')
                ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
        });
        const nodos = [];
        while (paso.nextNode()) nodos.push(paso.currentNode);
        nodos.forEach((n) => {
            const frase = n.splitText(n.nodeValue.search(/\bOpcionalmente\b/));
            const tmp = document.createElement('span');
            tmp.innerHTML = `${OPCIONAL} `;
            frase.before(...tmp.childNodes);
        });
    }

    let ultimaVista = '';
    // La portada usa la cabecera grande con el grabado; el resto, la cabecera reducida.
    const INTERIOR = new Set(['p', 'nueva', 'biblioteca', 'buscar']);
    const modoDe = (cat) => (cat && (CAT[cat] || INTERIOR.has(cat)) ? 'interior' : 'portada');
    async function router() {
        const partes = (location.hash || '#/').split('/');
        const [, cat = '', id = '', marca = ''] = partes;
        const vista = `${cat}/${id}`;
        const conMarca = Boolean(CAT[cat] && id && marca);
        // Mismo artículo con otra ancla: solo se desplaza.
        if (conMarca && vista === ultimaVista && irAncla(marca)) return;
        $wd.dataset.modo = modoDe(cat);
        if (espia) { espia.parar(); espia = null; }
        if (abismo) { abismo(); abismo = null; }
        try {
            await cargarPrivadas();
            if (cat === 'p') await vistaPrivada(id, marca, partes[4] === 'editar');
            else if (cat === 'nueva') await vistaPrivada(id, '', true);
            // La Biblioteca ya no es una sección: cada ficha está en su categoría. El DM conserva
            // la lista de gestión (compartir, editar) en #/biblioteca; los demás van al índice.
            else if (cat === 'biblioteca') { if (boot.admin) await vistaBiblioteca(id); else { location.replace('#/'); return; } }
            else if (cat === 'buscar') {
                const t = decodeURIComponent(id || '');
                if ($q.value !== t) $q.value = t;
                await vistaBuscar(t);
            } else if (!cat) await vistaInicio();
            else if (cat === 'conjuros') await (id ? vistaConjuro(id) : vistaConjuros());
            else if (cat === 'clases') await (id ? vistaClase(id, marca, partes[4] || '') : vistaClases());
            else if (['razas', 'trasfondos', 'dotes'].includes(cat)) await vistaSimple(cat, id);
            else if (cat === 'objetos') await (id ? vistaObjeto(id) : vistaObjetos());
            else if (cat === 'equipo') await vistaEquipo();
            else if (cat === 'monstruos') await (id ? vistaMonstruo(id) : vistaMonstruos());
            else if (cat === 'reglas') await vistaReglas(id);
            else if (cat === 'varios') await vistaVarios();
            else await vistaInicio();
            anclarTitulos($vista);
            marcarOpcionales($vista);
            notasFoundry($vista);
            prepararDados($vista);
        } catch (err) {
            console.error(err);
            error('No pude abrir esta parte del compendio. Revisa tu conexión e inténtalo de nuevo.');
        }
        ultimaVista = vista;
        enlaceBusqueda();
        if (restaurarPosicion()) return;
        if (cat === 'buscar') return;
        if (!(conMarca && irAncla(marca))) window.scrollTo(0, 0);
    }
    /* -------------------------------------------------------------- volver al mismo lugar
       Al salir de una página se guarda su posición (y los filtros de las listas) en la sesión del
       navegador. Al volver de una ficha a su lista (migas, «Volver a…» o el botón Atrás), la lista
       se abre con la misma búsqueda, los mismos filtros y en la misma posición. Si la ficha se abrió
       desde la búsqueda global, muestra además «Volver a los resultados». */
    const leerSesion = (k, def) => { try { return JSON.parse(sessionStorage.getItem(k)) ?? def; } catch { return def; } };
    const guardarSesion = (k, v) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* modo privado */ } };
    const posiciones = leerSesion('wd-posiciones', {});
    const filtrosGuardados = leerSesion('wd-filtros', {});
    Object.assign(filtroConj, filtrosGuardados.conjuros || {});
    Object.assign(filtroObj, filtrosGuardados.objetos || {});
    Object.assign(filtroCat, filtrosGuardados.catalogo || {});
    const vistaDe = (h) => (h || '#/').split('/').slice(0, 3).join('/');
    // Categoría de la que cuelga una dirección: «#/p/razas/x» y «#/razas/x» → razas.
    const catDe = (h) => { const p = (h || '#/').split('/'); return p[1] === 'p' ? p[2] : p[1]; };
    const esLista = (h) => { const p = (h || '#/').split('/'); return (CAT[p[1]] && !p[2]) || p[1] === 'buscar' || p[1] === 'biblioteca'; };
    let hashAnterior = '';
    window.addEventListener('hashchange', (ev) => {
        const viejo = new URL(ev.oldURL).hash || '#/';
        hashAnterior = viejo;
        posiciones[viejo] = Math.round(window.scrollY);
        guardarSesion('wd-posiciones', posiciones);
        guardarSesion('wd-filtros', { conjuros: filtroConj, objetos: filtroObj, catalogo: filtroCat });
        const bus = leerSesion('wd-desde-busqueda', null);
        if (viejo.startsWith('#/buscar/') && !esLista(location.hash)) guardarSesion('wd-desde-busqueda', { busqueda: viejo, destino: vistaDe(location.hash) });
        else if (bus && vistaDe(location.hash) !== bus.destino && location.hash !== bus.busqueda) guardarSesion('wd-desde-busqueda', null);
    });
    // Tras pintar la vista: ¿se vuelve de una ficha a su lista? Entonces, a la posición de antes.
    function restaurarPosicion() {
        const h = location.hash || '#/';
        if (!esLista(h) || !hashAnterior || esLista(hashAnterior) || posiciones[h] == null) return false;
        if (!h.startsWith('#/buscar/') && !h.startsWith('#/biblioteca') && catDe(hashAnterior) !== catDe(h)) return false;
        window.scrollTo(0, posiciones[h]);
        return true;
    }
    function enlaceBusqueda() {
        const bus = leerSesion('wd-desde-busqueda', null);
        const ruta = $vista.querySelector('.wd-ruta');
        if (!bus || !ruta || vistaDe(location.hash) !== bus.destino) return;
        const q = decodeURIComponent(bus.busqueda.split('/').slice(2).join('/'));
        ruta.insertAdjacentHTML('beforeend', `<a class="wd-desde-busqueda" href="${esc(bus.busqueda)}"><span aria-hidden="true">‹</span> Volver a los resultados de «${esc(q)}»</a>`);
    }
    window.addEventListener('hashchange', router);

    // Atajo del buscador rápido (consulta.js) junto al buscador: solo con teclado y ratón.
    const $atajo = document.getElementById('wd-atajo');
    if ($atajo && window.FavorConsulta && typeof window.FavorConsulta.abrir === 'function'
        && matchMedia('(hover: hover) and (pointer: fine)').matches) {
        const atajo = String(window.FavorConsulta.atajo || 'Ctrl K');
        $atajo.innerHTML = `<kbd>${esc(atajo)}</kbd>`;
        $atajo.setAttribute('aria-label', `Abrir el buscador rápido (${atajo})`);
        $atajo.title = `Buscador rápido: ${atajo}`;
        $atajo.hidden = false;
        $atajo.addEventListener('click', () => window.FavorConsulta.abrir());
    }
    router();
})();
