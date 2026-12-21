/* Favor de Jack · Wikidot — compendio 5e (SRD 5.1) en español.
   Página de una sola vista: la dirección (#/categoria/id) decide qué se muestra.
   Los datos son JSON estáticos en ../data/ y se cargan solo cuando hacen falta. */
(() => {
    'use strict';

    const boot = JSON.parse(document.getElementById('wd-boot').textContent || '{}');
    const $vista = document.getElementById('wd-vista');
    const $tabs = document.getElementById('wd-tabs');
    const $q = document.getElementById('wd-q');
    const $toast = document.getElementById('wd-toast');

    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const norm = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    // Igual que ancla() de herramientas/indice.py: el índice de búsqueda enlaza a estas anclas.
    const ancla = (v) => norm(v).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    /* -------------------------------------------------------------- categorías */
    const CATS = [
        { id: 'conjuros', n: 'Conjuros', d: 'Los 319 conjuros del SRD, con filtros por clase, nivel y escuela.', icono: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z' },
        { id: 'clases', n: 'Clases', d: 'Las 12 clases con sus rasgos por nivel y el índice de subclases.', icono: 'M4 20l7-7M9 4l11 11-3 3L6 7zM14 4l6 6' },
        { id: 'razas', n: 'Razas y linajes', d: 'Las razas del SRD con sus subrazas y el índice de linajes.', icono: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6' },
        { id: 'trasfondos', n: 'Trasfondos', d: 'Trasfondos de personaje.', icono: 'M5 4h11l3 3v13H5zM9 10h6M9 14h6' },
        { id: 'dotes', n: 'Dotes', d: 'Dotes generales y raciales.', icono: 'M12 3l3 6 6 1-4.5 4 1 6L12 17l-5.5 3 1-6L3 10l6-1z' },
        { id: 'objetos', n: 'Objetos mágicos', d: 'Unos 240 objetos mágicos, por tipo y rareza.', icono: 'M12 3l7 6-7 12L5 9zM5 9h14M9 9l3 12 3-12' },
        { id: 'monstruos', n: 'Bestiario', d: 'Los 317 monstruos del SRD, con filtros por tipo, tamaño y desafío.', icono: 'M5 20c2-5 4-10 8-16M10 21c2-4 4-8 8-13M15 21c1.5-2.5 3-5 5-8' },
        { id: 'reglas', n: 'Reglas', d: 'Combate, magia, condiciones, equipo y herramientas del DM.', icono: 'M12 3v18M7 21h10M5 7h14M5 7l-3 6h6zM19 7l-3 6h6z' },
        { id: 'varios', n: 'Varios', d: 'Compañeros y otras secciones de la wiki.', icono: 'M4 6h16M4 12h16M4 18h10' },
    ];
    const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));
    const BIBLIO = { id: 'biblioteca', n: 'Biblioteca del gremio', icono: 'M6 3h9l3 3v15H6zM9 3v6l2-1.5L13 9V3' };
    const privadas = new Map();   // «cat/id» → resumen de la entrada privada (solo admin)
    const refIndice = new Map();  // «cat/id» → entrada del índice de la wiki
    const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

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
        const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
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
    function pestañas(actual) {
        $tabs.innerHTML = (boot.lector ? [BIBLIO, ...CATS] : CATS).map((c) => `<a href="#/${c.id}"${c.id === actual ? ' aria-current="page"' : ''}>${svg(c.icono)}<span>${esc(c.n)}</span></a>`).join('');
    }
    function migas(partes) {
        return `<nav class="wd-migas" aria-label="Ruta"><a href="#/">Inicio</a>${partes.map(([t, h]) => h ? ` › <a href="${h}">${esc(t)}</a>` : ` › <span>${esc(t)}</span>`).join('')}</nav>`;
    }
    function enlaceOriginal(url, texto = 'Ver en dnd5e.wikidot.com') {
        return url ? `<a class="wd-ext" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(texto)} ↗</a>` : '';
    }
    // Índice de lo que no está en el SRD: nombre traducido y enlace a la wiki, agrupado.
    function itemIndice(x, cat) {
        const sub = x.n !== x.en ? ` <small>${esc(x.en)}</small>` : '';
        if (!x.id || (!boot.admin && !privadas.has(`${cat}/${x.id}`))) return `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.n)}</a>${sub}</li>`;
        const p = privadas.get(`${cat}/${x.id}`);
        return `<li class="${p ? 'wd-tiene' : ''}"><a href="#/p/${cat}/${esc(x.id)}">${esc(p ? p.n : x.n)}</a>${p ? ' <span class="wd-tag" title="En tu biblioteca">' + (p.traducida ? '✓ traducida' : 'guardada') + '</span>' : ''}${sub}
            <a class="wd-mini-ext" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="Abrir en la wiki">↗</a></li>`;
    }
    function indice(lista, titulo, ocultar = new Set(), cat = '') {
        const items = (lista || []).filter((x) => !ocultar.has(x.en));
        if (!items.length) return '';
        items.forEach((x) => { if (x.id && cat) refIndice.set(`${cat}/${x.id}`, x); });
        const grupos = new Map();
        items.forEach((x) => { const g = x.grupo || 'Otras'; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(x); });
        return `<section class="wd-indice"><h2>${esc(titulo)}</h2>
            <p class="wd-nota">${boot.admin
                ? 'Fuera del SRD. Abre una entrada para guardar en tu biblioteca privada el texto de tu libro y su traducción y decidir si la compartes. ↗ abre la wiki.'
                : boot.lector ? 'Las fichas compartidas se abren aquí. Los demás enlaces llevan a la wiki.' : 'Fuera del SRD: cada nombre abre la página original (en inglés).'}</p>
            ${[...grupos].map(([g, xs]) => `<div class="wd-grupo"><h3>${esc(g)}</h3><ul>${xs.map((x) => itemIndice(x, cat)).join('')}</ul></div>`).join('')}
        </section>`;
    }
    function error(msg) {
        $vista.innerHTML = `<p class="wd-error">${esc(msg)}</p>`;
    }
    function titulo(t) { document.title = `${t ? t + ' · ' : ''}Wikidot · Favor de Jack`; }

    /* -------------------------------------------------------------- portada */
    async function vistaInicio() {
        pestañas('');
        titulo('');
        $vista.innerHTML = `<div class="wd-portada">
            <p class="wd-intro">Bienvenido a la biblioteca del gremio. Aquí está el <strong>SRD de D&amp;D 5e</strong> (reglas de 2014) traducido al español,
            ordenado como <em>dnd5e.wikidot.com</em>, con un bestiario de 317 monstruos. Lo que pertenece a otros libros aparece como índice con enlace a la wiki original.</p>
            <p class="wd-nota">Consulta rápida: pulsa <kbd>Ctrl</kbd> + <kbd>K</kbd> en cualquier página del sitio para buscar aquí, y pasa el ratón
            (o toca, en el móvil) por un conjuro, objeto mágico, estado o monstruo para ver su ficha sin salir de la página.</p>
            <div class="wd-cartas">${CATS.map((c) => `<a class="wd-carta" href="#/${c.id}">
                <span class="wd-carta-icono">${svg(c.icono)}</span>
                <span class="wd-carta-txt"><strong>${esc(c.n)}</strong><small>${esc(c.d)}</small></span>
                <span class="wd-carta-num" data-num="${c.id}"></span></a>`).join('')}</div></div>`;
        // Cuentas sin bloquear la portada (el bestiario se cuenta con el índice, que pesa menos).
        const datosDe = (c) => (c === 'monstruos'
            ? cargar('indice').then((d) => ({ srd: d.e.filter((x) => x[0] === 'monstruos') }))
            : cargar(c));
        CATS.forEach((c) => datosDe(c.id).then((d) => {
            const el = $vista.querySelector(`[data-num="${c.id}"]`);
            if (!el) return;
            const srd = entradas(c.id, d).length;
            const fuera = c.id === 'varios' ? d.length : (d.indice || []).length + (c.id === 'clases' ? d.srd.reduce((s, x) => s + x.otras.length, 0) : 0);
            el.textContent = srd ? `${srd}${fuera ? ' · +' + fuera : ''}` : (fuera ? `${fuera}` : '');
        }).catch(() => {}));
    }

    /* -------------------------------------------------------------- conjuros */
    const NIVEL = (n) => (n === 0 ? 'Truco' : `Nivel ${n}`);
    const filtroConj = { clase: '', nivel: 'todos', escuela: '', ritual: false, conc: false, texto: '' };

    async function vistaConjuros() {
        pestañas('conjuros'); titulo('Conjuros');
        const lista = await cargar('conjuros');
        const clases = [...new Set(lista.flatMap((s) => s.clases))].sort((a, b) => a.localeCompare(b, 'es'));
        const escuelas = [...new Set(lista.map((s) => s.escuela))].sort((a, b) => a.localeCompare(b, 'es'));
        $vista.innerHTML = `${migas([['Conjuros']])}
            <div class="wd-barra">
                <div class="wd-chips" role="group" aria-label="Lista de clase">
                    <button type="button" data-clase="">Todas</button>${clases.map((c) => `<button type="button" data-clase="${esc(c)}">${esc(c)}</button>`).join('')}
                </div>
                <div class="wd-filtros">
                    <input type="search" id="wd-fq" placeholder="Filtrar por nombre" value="${esc(filtroConj.texto)}" aria-label="Filtrar conjuros por nombre">
                    <select id="wd-fesc" aria-label="Escuela"><option value="">Todas las escuelas</option>${escuelas.map((e) => `<option${e === filtroConj.escuela ? ' selected' : ''}>${esc(e)}</option>`).join('')}</select>
                    <label class="wd-check"><input type="checkbox" id="wd-frit"${filtroConj.ritual ? ' checked' : ''}> Ritual</label>
                    <label class="wd-check"><input type="checkbox" id="wd-fcon"${filtroConj.conc ? ' checked' : ''}> Concentración</label>
                </div>
            </div>
            <div class="wd-niveles" role="tablist" aria-label="Nivel">
                <button type="button" role="tab" data-nivel="todos">Todos</button>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" role="tab" data-nivel="${n}">${n === 0 ? 'Trucos' : n}</button>`).join('')}
            </div>
            <div id="wd-res"></div>${extrasPrivadas('conjuros')}`;
        const pintar = () => {
            $vista.querySelectorAll('[data-clase]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.clase === filtroConj.clase)));
            $vista.querySelectorAll('[data-nivel]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.nivel === filtroConj.nivel)));
            const t = norm(filtroConj.texto);
            const xs = lista.filter((s) => (!filtroConj.clase || s.clases.includes(filtroConj.clase))
                && (filtroConj.nivel === 'todos' || String(s.nivel) === filtroConj.nivel)
                && (!filtroConj.escuela || s.escuela === filtroConj.escuela)
                && (!filtroConj.ritual || s.ritual) && (!filtroConj.conc || s.conc)
                && (!t || norm(s.n).includes(t) || norm(s.en).includes(t)));
            const porNivel = new Map();
            xs.forEach((s) => { if (!porNivel.has(s.nivel)) porNivel.set(s.nivel, []); porNivel.get(s.nivel).push(s); });
            document.getElementById('wd-res').innerHTML = xs.length ? [...porNivel].map(([n, ss]) => `
                <h2 class="wd-subt">${n === 0 ? 'Trucos' : 'Nivel ' + n} <small>${ss.length}</small></h2>
                <div class="wd-tabla"><table class="wd-lista">
                    <thead><tr><th>Conjuro</th><th>Escuela</th><th>Tiempo</th><th>Alcance</th><th>Duración</th><th>Comp.</th></tr></thead>
                    <tbody>${ss.map((s) => `<tr>
                        <td><a href="#/conjuros/${esc(s.id)}">${esc(s.n)}</a>${s.ritual ? ' <span class="wd-tag" title="Ritual">R</span>' : ''}${s.conc ? ' <span class="wd-tag" title="Concentración">C</span>' : ''}</td>
                        <td>${esc(s.escuela)}</td><td>${esc(s.tiempo)}</td><td>${esc(s.alcance)}</td><td>${esc(s.duracion)}</td><td>${esc(s.comp.split(' (')[0])}</td></tr>`).join('')}</tbody>
                </table></div>`).join('') : '<p class="wd-vacio">Ningún conjuro coincide con esos filtros.</p>';
        };
        $vista.querySelectorAll('[data-clase]').forEach((b) => b.addEventListener('click', () => { filtroConj.clase = b.dataset.clase; pintar(); }));
        $vista.querySelectorAll('[data-nivel]').forEach((b) => b.addEventListener('click', () => { filtroConj.nivel = b.dataset.nivel; pintar(); }));
        document.getElementById('wd-fq').addEventListener('input', (e) => { filtroConj.texto = e.target.value; pintar(); });
        document.getElementById('wd-fesc').addEventListener('change', (e) => { filtroConj.escuela = e.target.value; pintar(); });
        document.getElementById('wd-frit').addEventListener('change', (e) => { filtroConj.ritual = e.target.checked; pintar(); });
        document.getElementById('wd-fcon').addEventListener('change', (e) => { filtroConj.conc = e.target.checked; pintar(); });
        pintar();
    }

    async function vistaConjuro(id) {
        pestañas('conjuros');
        const s = (await cargar('conjuros')).find((x) => x.id === id);
        if (!s) return error('No encontré ese conjuro.');
        titulo(s.n);
        const linea = `${s.nivel === 0 ? `Truco de ${s.escuela.toLowerCase()}` : `${s.escuela} de nivel ${s.nivel}`}${s.ritual ? ' (ritual)' : ''}`;
        $vista.innerHTML = `${migas([['Conjuros', '#/conjuros'], [s.n]])}
            <article class="wd-ficha">
                <header><h2>${esc(s.n)}</h2><p class="wd-en">${esc(s.en)}</p><p class="wd-linea">${esc(linea)}</p></header>
                <dl class="wd-datos">
                    <div><dt>Tiempo de lanzamiento</dt><dd>${esc(s.tiempo)}</dd></div>
                    <div><dt>Alcance</dt><dd>${esc(s.alcance)}</dd></div>
                    <div><dt>Componentes</dt><dd>${esc(s.comp)}</dd></div>
                    <div><dt>Duración</dt><dd>${s.conc ? 'Concentración, ' : ''}${esc(s.conc ? s.duracion.replace(/^Hasta/, 'hasta') : s.duracion)}</dd></div>
                </dl>
                <div class="wd-texto">${seguro(s.html)}</div>
                <p class="wd-listas"><strong>Listas de conjuros:</strong> ${s.clases.map((c) => `<button type="button" class="wd-link" data-ir-clase="${esc(c)}">${esc(c)}</button>`).join(', ')}</p>
                <footer>${enlaceOriginal(s.wikidot)}</footer>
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
        $vista.innerHTML = `${migas([['Clases']])}
            <div class="wd-cartas wd-cartas-clase">${d.srd.map((c) => `<a class="wd-carta" href="#/clases/${esc(c.id)}">
                <span class="wd-carta-txt"><strong>${esc(c.n)}</strong><small>${esc(c.subclase_srd)} · ${c.otras.length} subclases más en la wiki</small></span></a>`).join('')}</div>
            <section class="wd-indice"><h2>Clases fuera del SRD</h2>
                <p class="wd-nota">Solo índice: cada nombre abre la página original.</p>
                ${d.fuera.map((c) => `<div class="wd-grupo"><h3><a href="${esc(c.wikidot)}" target="_blank" rel="noopener noreferrer">${esc(c.n)}</a></h3>
                    <ul>${c.otras.map((x) => { refIndice.set(`clases/${x.id}`, x); return itemIndice(x, 'clases'); }).join('')}</ul></div>`).join('')}
            </section>${extrasPrivadas('clases')}`;
    }

    async function vistaClase(id) {
        pestañas('clases');
        const c = (await cargar('clases')).srd.find((x) => x.id === id);
        if (!c) return error('No encontré esa clase.');
        titulo(c.n);
        $vista.innerHTML = `${migas([['Clases', '#/clases'], [c.n]])}
            <article class="wd-ficha wd-ficha-ancha">
                <header><h2>${esc(c.n)}</h2><p class="wd-en">${esc(c.en)}</p><p class="wd-linea">Subclase del SRD: ${esc(c.subclase_srd)}</p></header>
                ${c.rasgos.length ? `<nav class="wd-indice-rasgos" aria-label="Rasgos"><strong>Rasgos:</strong> ${c.rasgos.map((r) => `<a href="#/clases/${esc(c.id)}/${esc(r.id)}">${esc(r.n)}</a>`).join(' · ')}</nav>` : ''}
                <div class="wd-texto">${seguro(c.html)}</div>
                ${c.rasgos.length ? `<h2 class="wd-subt">Rasgos de clase</h2>${c.rasgos.map((r) => `<section class="wd-rasgo" id="${esc(r.id)}"><h3>${esc(r.n)}</h3><div class="wd-texto">${seguro(r.html)}</div></section>`).join('')}` : ''}
                ${indice(c.otras, `Subclases de ${c.n} en la wiki`, new Set(), 'clases')}
                <footer>${enlaceOriginal(c.wikidot)}</footer>
            </article>`;
    }

    /* -------------------------------------------------------------- razas, trasfondos, dotes */
    async function vistaSimple(cat, id) {
        pestañas(cat);
        const d = await cargar(cat);
        const c = CAT[cat];
        if (id) {
            const x = d.srd.find((e) => e.id === id);
            if (!x) return error('No encontré esa entrada.');
            titulo(x.n);
            $vista.innerHTML = `${migas([[c.n, '#/' + cat], [x.n]])}
                <article class="wd-ficha">
                    <header><h2>${esc(x.n)}</h2><p class="wd-en">${esc(x.en)}</p></header>
                    <div class="wd-texto">${seguro(x.html)}</div>
                    ${(x.subrazas || []).map((s) => `<section class="wd-rasgo"><h3>${esc(s.n)}</h3><div class="wd-texto">${seguro(s.html)}</div></section>`).join('')}
                    <footer>${enlaceOriginal(x.wikidot)}</footer>
                </article>`;
            return;
        }
        titulo(c.n);
        const enSrd = new Set(d.srd.map((x) => x.en));
        $vista.innerHTML = `${migas([[c.n]])}
            <h2 class="wd-subt">En el SRD <small>${d.srd.length}</small></h2>
            <div class="wd-cartas wd-cartas-clase">${d.srd.map((x) => `<a class="wd-carta" href="#/${cat}/${esc(x.id)}">
                <span class="wd-carta-txt"><strong>${esc(x.n)}</strong>${x.subrazas && x.subrazas.length ? `<small>${x.subrazas.map((s) => esc(s.n)).join(', ')}</small>` : ''}</span></a>`).join('')}</div>
            ${indice(d.indice, cat === 'razas' ? 'Todos los linajes de la wiki' : `${c.n} de la wiki`, enSrd, cat)}
            ${cat === 'dotes' ? indice(d.raciales, 'Dotes raciales', new Set(), cat) : ''}
            ${extrasPrivadas(cat)}`;
    }

    /* -------------------------------------------------------------- objetos mágicos */
    const filtroObj = { tipo: '', rareza: '', texto: '' };
    const RAREZAS = ['Común', 'Poco común', 'Raro', 'Muy raro', 'Legendario', 'Artefacto', 'Variable'];
    async function vistaObjetos() {
        pestañas('objetos'); titulo('Objetos mágicos');
        const d = await cargar('objetos');
        const tipos = [...new Set(d.srd.map((x) => x.tipo))].sort((a, b) => a.localeCompare(b, 'es'));
        $vista.innerHTML = `${migas([['Objetos mágicos']])}
            <div class="wd-barra"><div class="wd-filtros">
                <input type="search" id="wd-oq" placeholder="Filtrar por nombre" value="${esc(filtroObj.texto)}" aria-label="Filtrar objetos por nombre">
                <select id="wd-otipo" aria-label="Tipo"><option value="">Todos los tipos</option>${tipos.map((t) => `<option${t === filtroObj.tipo ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>
                <select id="wd-orar" aria-label="Rareza"><option value="">Todas las rarezas</option>${RAREZAS.map((t) => `<option${t === filtroObj.rareza ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>
            </div></div>
            <div id="wd-res"></div>
            ${indice(d.indice, 'Equipo y objetos en la wiki', new Set(), 'objetos')}
            ${extrasPrivadas('objetos')}
            <p class="wd-nota">Las armas y armaduras normales del gremio están en <a href="../armeria/">Armas y Armaduras</a>; las tablas de equipo del SRD, en <a href="#/reglas">Reglas › Equipo</a>.</p>`;
        const pintar = () => {
            const t = norm(filtroObj.texto);
            const xs = d.srd.filter((x) => (!filtroObj.tipo || x.tipo === filtroObj.tipo) && (!filtroObj.rareza || x.rareza === filtroObj.rareza)
                && (!t || norm(x.n).includes(t) || norm(x.en).includes(t)));
            document.getElementById('wd-res').innerHTML = xs.length ? `<p class="wd-cuenta">${xs.length} objetos</p><div class="wd-tabla"><table class="wd-lista">
                <thead><tr><th>Objeto</th><th>Tipo</th><th>Rareza</th><th>Sintonía</th></tr></thead>
                <tbody>${xs.map((x) => `<tr><td><a href="#/objetos/${esc(x.id)}">${esc(x.n)}</a></td><td>${esc(x.tipo)}</td>
                    <td><span class="wd-rareza" data-r="${esc(norm(x.rareza).replace(/\s+/g, '-'))}">${esc(x.rareza)}</span></td><td>${x.sintonia ? 'Sí' : '—'}</td></tr>`).join('')}</tbody>
            </table></div>` : '<p class="wd-vacio">Ningún objeto coincide con esos filtros.</p>';
        };
        document.getElementById('wd-oq').addEventListener('input', (e) => { filtroObj.texto = e.target.value; pintar(); });
        document.getElementById('wd-otipo').addEventListener('change', (e) => { filtroObj.tipo = e.target.value; pintar(); });
        document.getElementById('wd-orar').addEventListener('change', (e) => { filtroObj.rareza = e.target.value; pintar(); });
        pintar();
    }
    async function vistaObjeto(id) {
        pestañas('objetos');
        const x = (await cargar('objetos')).srd.find((e) => e.id === id);
        if (!x) return error('No encontré ese objeto.');
        titulo(x.n);
        $vista.innerHTML = `${migas([['Objetos mágicos', '#/objetos'], [x.n]])}
            <article class="wd-ficha">
                <header><h2>${esc(x.n)}</h2><p class="wd-en">${esc(x.en)}</p>
                <p class="wd-linea">${esc(x.tipo)}, <span class="wd-rareza" data-r="${esc(norm(x.rareza).replace(/\s+/g, '-'))}">${esc(x.rareza.toLowerCase())}</span>${x.sintonia ? ' (requiere sintonización)' : ''}</p></header>
                <div class="wd-texto">${seguro(x.html)}</div>
                ${x.variantes.length ? `<p class="wd-listas"><strong>Variantes:</strong> ${x.variantes.map(esc).join(', ')}</p>` : ''}
            </article>`;
    }

    /* -------------------------------------------------------------- bestiario */
    const TAMANOS = ['Diminuto', 'Pequeño', 'Mediano', 'Grande', 'Enorme', 'Gargantuesco'];
    const VDS = ['0', '1/8', '1/4', '1/2', ...Array.from({ length: 30 }, (_, i) => String(i + 1))];
    const vdNum = (v) => (String(v).includes('/') ? 1 / Number(String(v).split('/')[1]) : Number(v));
    const ORDEN_MON = { n: 'Nombre', vd: 'Desafío', tipo: 'Tipo', tam: 'Tamaño' };
    const filtroMon = { texto: '', tipo: '', tam: '', min: '0', max: '30', grupo: '', seccion: '', leg: false, conj: false, orden: 'n' };
    const CARS = ['FUE', 'DES', 'CON', 'INT', 'SAB', 'CAR'];
    const modif = (v) => Math.floor((v - 10) / 2);
    const signo = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
    // «18d8 + 54» → dado que se tira con un clic (el texto ya viene escapado).
    const conDados = (t) => t.replace(/\b(\d+d\d+(?:\s?[+−-]\s?\d+)?)\b/g, (m) => `<span class="wd-dado" data-tirada="${m.replace(/\s+/g, '').replace(/−/g, '-')}">${m}</span>`);
    // «Des +5, Sigilo +7» → cada bonificador tira 1d20 con un clic.
    const conBonos = (t) => t.replace(/([+−-])(\d+)\b(?![^<]*>)/g, (m, sg, n) => `<span class="wd-dado wd-mod" data-tirada="1d20${sg === '+' ? '+' : '-'}${n}">${m}</span>`);

    function filaMonstruo(m) {
        return `<tr>
            <td><a href="#/monstruos/${esc(m.id)}">${esc(m.n)}</a>${m.legendarias.length ? ' <span class="wd-tag" title="Acciones legendarias">L</span>' : ''}${m.conjuros ? ' <span class="wd-tag" title="Lanza conjuros">C</span>' : ''}<small class="wd-mon-en">${esc(m.en)}</small></td>
            <td class="wd-c-vd">${esc(m.vd)}</td><td>${esc(m.tipo)}</td><td class="wd-c-tam">${esc(m.tam)}</td>
            <td class="wd-c-num">${m.ca}</td><td class="wd-c-num">${m.pg}</td></tr>`;
    }

    async function vistaMonstruos() {
        pestañas('monstruos'); titulo('Bestiario');
        const d = await cargar('monstruos');
        const lista = d.srd;
        const tipos = [...new Set(lista.map((m) => m.tipo))].sort((a, b) => a.localeCompare(b, 'es'));
        const grupos = [...new Set(lista.map((m) => m.grupo).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
        const secciones = [...new Set(lista.map((m) => m.seccion))];
        const opciones = (xs, actual, todos) => `<option value="">${esc(todos)}</option>${xs.map((x) => `<option${x === actual ? ' selected' : ''}>${esc(x)}</option>`).join('')}`;
        $vista.innerHTML = `${migas([['Bestiario']])}
            <div class="wd-barra">
                <div class="wd-chips" role="group" aria-label="Tamaño">
                    <button type="button" data-tam="">Todos</button>${TAMANOS.map((t) => `<button type="button" data-tam="${esc(t)}">${esc(t)}</button>`).join('')}
                </div>
                <div class="wd-filtros">
                    <input type="search" id="wd-mq" placeholder="Filtrar por nombre (español o inglés)" value="${esc(filtroMon.texto)}" aria-label="Filtrar monstruos por nombre">
                    <select id="wd-mtipo" aria-label="Tipo">${opciones(tipos, filtroMon.tipo, 'Todos los tipos')}</select>
                    <select id="wd-mgrupo" aria-label="Familia">${opciones(grupos, filtroMon.grupo, 'Todas las familias')}</select>
                    <select id="wd-msec" aria-label="Parte del SRD">${opciones(secciones, filtroMon.seccion, 'Monstruos, animales y PNJ')}</select>
                </div>
                <div class="wd-filtros">
                    <label class="wd-check">Desafío de <select id="wd-mmin" aria-label="Desafío mínimo">${VDS.map((v) => `<option${v === filtroMon.min ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
                    <label class="wd-check">a <select id="wd-mmax" aria-label="Desafío máximo">${VDS.map((v) => `<option${v === filtroMon.max ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
                    <label class="wd-check"><input type="checkbox" id="wd-mleg"${filtroMon.leg ? ' checked' : ''}> Legendario</label>
                    <label class="wd-check"><input type="checkbox" id="wd-mconj"${filtroMon.conj ? ' checked' : ''}> Lanza conjuros</label>
                    <label class="wd-check">Ordenar por <select id="wd-morden" aria-label="Ordenar por">${Object.entries(ORDEN_MON).map(([k, t]) => `<option value="${k}"${k === filtroMon.orden ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
                    <button type="button" class="wd-btn" id="wd-mlimpiar">Quitar filtros</button>
                </div>
            </div>
            <div id="wd-res"></div>
            ${extrasPrivadas('monstruos')}
            <p class="wd-nota">Abre un monstruo para ver su perfil completo: los dados, las tiradas de salvación y los ataques se tiran con un clic.</p>`;
        const pintar = () => {
            $vista.querySelectorAll('[data-tam]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tam === filtroMon.tam)));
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
            document.getElementById('wd-res').innerHTML = xs.length ? `<p class="wd-cuenta">${xs.length} de ${lista.length} monstruos</p>
                <div class="wd-tabla"><table class="wd-lista wd-lista-mon">
                    <thead><tr><th>Monstruo</th><th class="wd-c-vd">VD</th><th>Tipo</th><th class="wd-c-tam">Tamaño</th><th class="wd-c-num">CA</th><th class="wd-c-num">PG</th></tr></thead>
                    <tbody>${xs.map(filaMonstruo).join('')}</tbody>
                </table></div>` : '<p class="wd-vacio">Ningún monstruo coincide con esos filtros.</p>';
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
        document.getElementById('wd-mlimpiar').addEventListener('click', () => {
            Object.assign(filtroMon, { texto: '', tipo: '', tam: '', min: '0', max: '30', grupo: '', seccion: '', leg: false, conj: false, orden: 'n' });
            vistaMonstruos();
        });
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
        $vista.innerHTML = `${migas([['Bestiario', '#/monstruos'], ...(m.grupo ? [[m.grupo, '#/monstruos']] : []), [m.n]])}
            <article class="wd-ficha wd-mon">
                <header><h2>${esc(m.n)}</h2><p class="wd-en">${esc(m.en)}</p><p class="wd-linea">${esc(m.linea)}</p></header>
                <div class="wd-mon-bloque">
                    ${linea('Clase de Armadura', esc(campo('Clase de Armadura') || String(m.ca)))}
                    ${linea('Puntos de golpe', conDados(esc(campo('Puntos de golpe') || String(m.pg))))}
                    ${linea('Velocidad', esc(campo('Velocidad') || '—'))}
                </div>
                <div class="wd-mon-car" role="table" aria-label="Características">
                    ${CARS.map((c, k) => `<div role="cell"><strong>${c}</strong><span>${m.car[k]}</span>
                        <span class="wd-dado wd-mod" data-tirada="1d20${modif(m.car[k]) >= 0 ? '+' : '-'}${Math.abs(modif(m.car[k]))}" title="Tirar 1d20 ${signo(modif(m.car[k]))}">(${signo(modif(m.car[k]))})</span></div>`).join('')}
                </div>
                <div class="wd-mon-bloque">
                    ${resto}
                    ${linea('Desafío', `${esc(m.vd)} (${Number(m.px).toLocaleString('es')} PX)${m.bc ? ` · bonificador por competencia ${signo(m.bc)}` : ''}`)}
                </div>
                <div class="wd-texto wd-mon-texto">
                    ${m.rasgos.map((i) => bloqueMon(i)).join('')}
                    ${m.acciones.length ? `<h3 class="wd-mon-sec">Acciones</h3>${m.acciones.map((i) => bloqueMon(i)).join('')}` : ''}
                    ${m.reacciones.length ? `<h3 class="wd-mon-sec">Reacciones</h3>${m.reacciones.map((i) => bloqueMon(i)).join('')}` : ''}
                    ${m.legendarias.length ? `<h3 class="wd-mon-sec">Acciones legendarias</h3>${m.leg_intro ? `<p>${esc(m.leg_intro)}</p>` : ''}${m.legendarias.map((i) => bloqueMon(i, true)).join('')}` : ''}
                </div>
                ${(m.variantes || []).map((v) => `<aside class="wd-mon-variante"><h3>${esc(v.n)}</h3><div class="wd-texto">${seguro(v.html)}</div></aside>`).join('')}
                ${m.desc ? `<section class="wd-mon-desc"><h3>Descripción</h3><div class="wd-texto">${seguro(m.desc)}</div></section>` : ''}
                ${extras.map(([t, h]) => `<details class="wd-original"><summary>${esc(t)}</summary><div class="wd-texto">${seguro(h)}</div></details>`).join('')}
                ${familia.length ? `<p class="wd-listas"><strong>${esc(m.grupo)}:</strong> ${familia.map((x) => `<a href="#/monstruos/${esc(x.id)}">${esc(x.n)}</a>`).join(' · ')}</p>` : ''}
                <footer><small class="wd-nota">SRD 5.1 en español, página ${m.pag} · ${esc(m.seccion)} · distancias en pies.</small></footer>
            </article>`;
        tiradasDeAtaque($vista.querySelector('.wd-mon-texto'));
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
                <div class="wd-lectura">
                    <aside class="wd-lateral" aria-label="${esc(r.grupo)}"><strong>${esc(r.grupo)}</strong>${hermanas.map((x) => `<a href="#/reglas/${esc(x.id)}"${x.id === r.id ? ' aria-current="page"' : ''}>${esc(x.n)}</a>`).join('')}</aside>
                    <article class="wd-ficha wd-ficha-ancha"><header><h2>${esc(r.n)}</h2><p class="wd-en">${esc(r.en.replace(/^\d+\.\s*/, ''))}</p></header>
                    <div class="wd-texto">${seguro(r.html)}</div></article>
                </div>`;
            return;
        }
        titulo('Reglas');
        const grupos = new Map();
        lista.forEach((x) => { if (!grupos.has(x.grupo)) grupos.set(x.grupo, []); grupos.get(x.grupo).push(x); });
        $vista.innerHTML = `${migas([['Reglas']])}<div class="wd-reglas">${[...grupos].map(([g, xs]) => `<section class="wd-grupo">
            <h3>${esc(g)}</h3><ul>${xs.map((x) => `<li><a href="#/reglas/${esc(x.id)}">${esc(x.n)}</a></li>`).join('')}</ul></section>`).join('')}</div>${extrasPrivadas('reglas')}`;
    }

    /* -------------------------------------------------------------- varios */
    async function vistaVarios() {
        pestañas('varios'); titulo('Varios');
        const d = await cargar('varios');
        $vista.innerHTML = `${migas([['Varios']])}${indice(d, 'Otras secciones de la wiki', new Set(), 'varios') || ''}${extrasPrivadas('varios')}`;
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
    let listaCargada = null;
    function cargarPrivadas(forzar = false) {
        if (!boot.lector) return Promise.resolve();
        if (!listaCargada || forzar) {
            listaCargada = api('lista').then((d) => {
                privadas.clear();
                d.entradas.forEach((e) => privadas.set(`${e.cat}/${e.id}`, e));
            }).catch((e) => { privadas.clear(); listaCargada = null; console.error(e); if (forzar) throw e; });
        }
        return listaCargada;
    }
    // Entradas privadas creadas a mano (sin página en el índice de la wiki) + botón «Nueva».
    function extrasPrivadas(cat) {
        if (!boot.admin) return '';
        const propias = [...privadas.values()].filter((e) => e.cat === cat && !refIndice.has(`${cat}/${e.id}`));
        return `<section class="wd-indice wd-privado"><h2>Tu biblioteca · ${esc(CAT[cat].n)}</h2>
            <p class="wd-nota">Puedes compartir cada ficha desde su página.</p>
            ${propias.length ? `<ul class="wd-lista-simple">${propias.map((e) => `<li><a href="#/p/${cat}/${esc(e.id)}">${esc(e.n)}</a>${e.libro ? ` <small>${esc(e.libro)}${e.pagina ? ', p. ' + esc(e.pagina) : ''}</small>` : ''}</li>`).join('')}</ul>` : ''}
            <a class="wd-btn" href="#/nueva/${cat}">+ Nueva entrada</a></section>`;
    }

    // Formato sencillo para los textos que pega el admin. Todo se escapa primero.
    function formato(texto) {
        const inline = (t) => esc(t)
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
            out.push(`<p>${par.map(inline).join('<br>')}</p>`);
        }
        return out.join('');
    }

    function conectarAcceso(cat = '', id = '') {
        if (!boot.admin) return;
        $vista.querySelectorAll('[data-acceso]').forEach((b) => b.addEventListener('click', async () => {
            const modo = b.dataset.acceso;
            if (!confirm(b.dataset.pregunta)) return;
            b.disabled = true;
            try {
                await api('acceso', { modo, cat, id });
                listaCargada = null;
                await router();
            } catch (err) { aviso(esc(err.message)); b.disabled = false; }
        }));
    }

    const filtros = {cat:'',grupo:'',busca:'',pagina:0};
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
    async function vistaBiblioteca() {
        if (!boot.lector) return error('Inicia sesión para consultar la biblioteca.');
        pestañas('biblioteca'); titulo(BIBLIO.n);
        if (!listaCargada) await cargarPrivadas(true);
        const xs = [...privadas.values()].map(e => ({...e, grupoVista:grupoFicha(e),
            buscar:norm([e.n,e.en,e.libro,e.grupo,e.id].join(' '))}));
        const nuevas = xs.filter(e => e.importada && !e.compartida).length;
        const total = xs.filter(e => e.compartida).length;
        const cats = CATS.filter(c => xs.some(e => e.cat === c.id));
        if (!cats.some(c=>c.id===filtros.cat)) filtros.cat='';
        $vista.innerHTML = `<section class="bf-catalogo">
        <header class="bf-encabezado"><div><small>BONFYR · D&D 5E</small><h2>Biblioteca del gremio</h2></div>
        <b>${xs.length.toLocaleString('es-CL')} fichas</b></header>
        ${boot.admin ? `<details class="bf-dm"><summary>Administrar · ${total} visibles para jugadores</summary>
          <p>Las importaciones se comparten automáticamente. Las fichas manuales empiezan privadas. Las notas son solo para el DM.</p>
          <div class="wd-chips">${nuevas ? '<button class="wd-btn" data-acceso="importadas" data-pregunta="¿Volver a mostrar todas las importadas, incluidas las que ocultaste?">Mostrar importadas</button>' : ''}
          ${total ? '<button class="wd-btn" data-acceso="retirar-todo" data-pregunta="¿Ocultar las fichas y pausar el acceso automático de los jugadores?">Ocultar todas</button>' : ''}</div>
          <p>Crear ficha privada</p><div class="wd-chips">${CATS.map(c=>`<a class="wd-btn" href="#/nueva/${c.id}">+ ${esc(c.n)}</a>`).join('')}</div></details>` : ''}
        <div class="bf-cats"><button type="button" data-bf="">Todo</button>${cats.map(c=>`<button type="button" data-bf="${c.id}">${esc(c.id==='objetos'?'Objetos y equipo':c.n)} <small>${xs.filter(e=>e.cat===c.id).length}</small></button>`).join('')}</div>
        <div class="bf-campos"><input type="search" id="wd-filtro" aria-label="Buscar en la biblioteca" placeholder="Nombre en español o inglés, libro…" value="${esc(filtros.busca)}">
        <select id="bf-grupo" aria-label="Filtrar por grupo"></select></div>
        <div id="wd-fichas"></div></section>`;
        const q=document.getElementById('wd-filtro'),sel=document.getElementById('bf-grupo'),out=document.getElementById('wd-fichas');
        const porGrupo=(a,b)=>prioridad(filtros.cat,a)-prioridad(filtros.cat,b)||orden.compare(a,b);
        function listar() {
            const {cat,grupo,busca}=filtros;
            const t=norm(busca.trim());
            const filas=xs.filter(e=>(!cat||e.cat===cat)&&(!grupo||grupo===e.grupoVista)&&e.buscar.includes(t))
                .sort((a,b)=>(cat ? porGrupo(a.grupoVista,b.grupoVista) || (cat==='clases' ? Number(!!a.grupo)-Number(!!b.grupo) : 0) : 0)||orden.compare(a.n,b.n)||orden.compare(a.en,b.en));
            const paginas=Math.ceil(filas.length/48);
            filtros.pagina=Math.max(0,Math.min(filtros.pagina,paginas-1));
            const inicio=filtros.pagina*48;
            let html='',anterior='';
            for(const e of filas.slice(inicio,inicio+48)){
                if(cat && anterior!==e.grupoVista){anterior=e.grupoVista;html+=`<h3>${esc(anterior)}</h3>`;}
                html+=`<a class="bf-ficha" href="#/p/${e.cat}/${esc(e.id)}"><strong>${esc(e.n)}</strong>
                ${e.en && e.en!==e.n ? `<span>${esc(e.en)}</span>` : ''}
                <small>${cat ? esc(e.libro || e.grupoVista) : esc(CAT[e.cat].n+' · '+e.grupoVista)}${boot.admin&&!e.compartida?' · Privada':''}</small></a>`;
            }
            out.innerHTML=filas.length ? `<p class="wd-cuenta">${inicio+1}–${Math.min(inicio+48,filas.length)} de ${filas.length}</p><div class="bf-grid">${html}</div>
            ${paginas>1?`<div class="bf-pages"><button data-paso="-1" ${inicio?'':'disabled'}>Anterior</button> ${filtros.pagina+1} / ${paginas} <button data-paso="1" ${filtros.pagina+1===paginas?'disabled':''}>Siguiente</button></div>`:''}`:'<p class="wd-vacio">No hay fichas para esta selección.</p>';
            out.querySelectorAll('[data-paso]').forEach(b=>b.onclick=()=>{filtros.pagina+=Number(b.dataset.paso);listar();q.scrollIntoView({block:'center'});});
        }
        function categoria() {
            const cat=filtros.cat;
            const grupos=[...new Set(xs.filter(e=>e.cat===cat).map(e=>e.grupoVista))].sort(porGrupo);
            sel.hidden=!cat;
            sel.innerHTML='<option value="">'+({clases:'Todas las clases',conjuros:'Todos los niveles',objetos:'Todas las rarezas y tipos'}[cat]||'Todos los grupos')+'</option>'+grupos.map(g=>`<option value="${esc(g)}">${esc(g)}</option>`).join('');
            if(!grupos.includes(filtros.grupo)) filtros.grupo='';
            sel.value=filtros.grupo;
            $vista.querySelectorAll('[data-bf]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.bf===cat));b.onclick=()=>{filtros.cat=b.dataset.bf;filtros.grupo='';filtros.pagina=0;categoria();};});
            listar();
        }
        q.oninput=()=>{filtros.busca=q.value;filtros.pagina=0;listar();};
        sel.onchange=()=>{filtros.grupo=sel.value;filtros.pagina=0;listar();};
        categoria();conectarAcceso();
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

    async function vistaPrivada(cat, id, editar) {
        if (!boot.lector || (!boot.admin && (editar || !id))) return error('No tienes acceso a esta vista.');
        if (!CAT[cat]) return error('Categoría no válida.');
        pestañas(cat);
        const [ref, d] = await Promise.all([id && boot.admin ? buscarRef(cat, id) : null, id ? api('leer', { cat, id }) : { entrada: null }]);
        const e = d.entrada;
        if (!boot.admin && !e) return error('Ficha no disponible.');
        const nombre = e ? e.n : ref ? ref.n : 'Nueva entrada';
        titulo(nombre);
        const volver = [[CAT[cat].n, '#/' + cat]];
        if (e && !editar) {
            $vista.innerHTML = `${migas([...volver, [e.n]])}
                <article class="wd-ficha">
                    <header><h2>${esc(e.n)}</h2>${e.en ? `<p class="wd-en">${esc(e.en)}</p>` : ''}
                    <p class="wd-linea">${e.libro ? `Fuente: <cite>${esc(e.libro)}</cite>${e.pagina ? `, p. ${esc(e.pagina)}` : ''}` : 'Fuente sin indicar'} · <span class="wd-tag">${!boot.admin || e.compartida ? 'Compartida' : 'Privada'}</span></p></header>
                    ${e.traduccion.trim() ? `<div class="wd-texto">${formato(e.traduccion)}</div>` : '<p class="wd-vacio">Aún no hay traducción.</p>'}
                    ${e.original.trim() ? `<details class="wd-original"${e.traduccion.trim() ? '' : ' open'}><summary>Texto original</summary><div class="wd-texto">${formato(e.original)}</div></details>` : ''}
                    ${boot.admin && e.notas?.trim() ? `<aside class="wd-notas"><strong>Notas del DM</strong><div class="wd-texto">${formato(e.notas)}</div></aside>` : ''}
                    <footer class="wd-acciones"><a class="wd-btn" href="#/biblioteca">${BIBLIO.n}</a>
                        ${boot.admin ? `<button class="wd-btn" data-acceso="${e.compartida ? 'retirar' : 'compartir'}" data-pregunta="${e.compartida ? '¿Retirar esta ficha de la vista de jugadores?' : '¿Compartir el original y la traducción con las cuentas activas?'}">${e.compartida ? 'Dejar de compartir' : 'Compartir con jugadores'}</button>
                        <a class="wd-btn" href="#/p/${cat}/${esc(e.id)}/editar">Editar</a>
                        ${e.url || (ref && ref.url) ? enlaceOriginal(e.url || ref.url) : ''}
                        <button type="button" class="wd-btn wd-btn-peligro" id="wd-borrar">Mover a la papelera</button>
                        <small>Actualizada ${esc((e.actualizado || '').slice(0, 16).replace('T', ' '))}</small>` : ''}</footer>
                </article>`;
            if (!boot.admin) return;
            conectarAcceso(cat, e.id);
            document.getElementById('wd-borrar').addEventListener('click', async () => {
                if (!confirm(`¿Mover «${e.n}» a la papelera? Se puede recuperar desde la carpeta wikidot/privado/_papelera/ del servidor.`)) return;
                try { await api('borrar', { cat, id: e.id }); await cargarPrivadas(true); location.hash = '#/biblioteca'; } catch (err) { aviso(esc(err.message)); }
            });
            return;
        }
        const v = e || { n: ref ? ref.n : '', en: ref ? ref.en : '', grupo: ref ? ref.grupo : '', libro: '', pagina: '', original: '', traduccion: '', notas: '', url: ref ? ref.url : '' };
        $vista.innerHTML = `${migas([...volver, [e ? `Editar ${e.n}` : nombre]])}
            <form class="wd-ficha wd-editor" id="wd-form">
                <header><h2>${e ? 'Editar entrada' : 'Nueva entrada'}</h2><p class="wd-linea">${esc(CAT[cat].n)} · las notas solo las ve el DM. Las importaciones son visibles salvo que las ocultes</p>
                ${ref && !e ? `<p class="wd-nota">Abre ${enlaceOriginal(ref.url, 'la página de la wiki')} como guía y copia aquí el texto de tu libro.</p>` : ''}</header>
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
        const previa = () => { document.getElementById('wd-previa').innerHTML = formato(form.traduccion.value); };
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
        if (t.length < 2) { $vista.innerHTML = '<p class="wd-vacio">Escribe al menos dos letras.</p>'; return; }
        const [idx, ...datos] = await Promise.all(['indice', ...BUSCABLES].map((c) => cargar(c).catch(() => null)));
        const res = [];
        BUSCABLES.forEach((cat, i) => {
            const d = datos[i]; if (!d) return;
            entradas(cat, d).forEach((x) => {
                const n = norm(x.n), en = norm(x.en);
                const p = n === t ? 0 : n.startsWith(t) ? 1 : n.includes(t) || en.includes(t) ? 2 : -1;
                if (p >= 0) res.push({ cat, x, p });
            });
            // Índice externo (solo nombres)
            const extra = cat === 'clases' ? d.srd.flatMap((c) => c.otras).concat(d.fuera.flatMap((c) => c.otras)) : (d.indice || []).concat(d.raciales || []);
            extra.forEach((x) => { if (!privadas.has(cat + "/" + x.id) && (norm(x.n).includes(t) || norm(x.en).includes(t))) res.push({ cat, x, p: 3, ext: true }); });
        });
        privadas.forEach((e) => { if (norm(e.n).includes(t) || norm(e.en).includes(t)) res.push({ cat: e.cat, x: e, p: 1, priv: true }); });
        res.sort((a, b) => a.p - b.p || a.x.n.localeCompare(b.x.n, 'es'));
        const top = res.slice(0, 80);
        // Encabezados dentro de los textos (reglas, rasgos de clase, rasgos de monstruos…).
        const titulos = ((idx && idx.h) || []).filter((h) => norm(h[3]).includes(t))
            .sort((a, b) => (norm(b[3]).startsWith(t) - norm(a[3]).startsWith(t)) || a[3].length - b[3].length || a[3].localeCompare(b[3], 'es'));
        const enTextos = titulos.length ? `<h2 class="wd-subt">En los textos <small>${titulos.length}${titulos.length > 60 ? ' (se muestran 60)' : ''}</small></h2>
            <ul class="wd-resultados">${titulos.slice(0, 60).map(([cat, id, a, tit, padre]) => `<li><a href="#/${cat}/${esc(id)}/${esc(a)}">${esc(tit)}</a>
                <span class="wd-tag">${esc(CAT[cat] ? CAT[cat].n : cat)}</span> <small>en ${esc(padre)}</small></li>`).join('')}</ul>` : '';
        $vista.innerHTML = `${migas([[`Buscar «${texto.trim()}»`]])}
            ${top.length ? `<p class="wd-cuenta">${res.length} resultados${res.length > 80 ? ' (se muestran 80)' : ''}</p><ul class="wd-resultados">${top.map(({ cat, x, ext, priv }) => priv
                ? `<li><a href="#/p/${cat}/${esc(x.id)}">${esc(x.n)}</a> <span class="wd-tag">${esc(CAT[cat].n)} · ${esc(BIBLIO.n)}</span></li>`
                : ext && boot.admin && x.id
                ? `<li><a href="#/p/${cat}/${esc(x.id)}">${esc(x.n)}</a> <span class="wd-tag">${esc(CAT[cat].n)} · índice</span></li>`
                : ext
                ? `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.n)}</a> <span class="wd-tag">${esc(CAT[cat].n)} · wiki ↗</span></li>`
                : `<li><a href="#/${cat}/${esc(x.id)}">${esc(x.n)}</a> <span class="wd-tag">${esc(CAT[cat].n)}</span>${x.nivel !== undefined ? ` <small>${esc(NIVEL(x.nivel))}</small>` : ''}${x.rareza ? ` <small>${esc(x.rareza)}</small>` : ''}${x.vd !== undefined ? ` <small>VD ${esc(x.vd)} · ${esc(x.tipo)}</small>` : ''}</li>`).join('')}</ul>`
                : (enTextos ? '' : '<p class="wd-vacio">Sin resultados.</p>')}
            ${enTextos}`;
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
    function aviso(html) {
        $toast.innerHTML = html; $toast.hidden = false;
        clearTimeout(toastT); toastT = setTimeout(() => { $toast.hidden = true; }, 4200);
    }
    $vista.addEventListener('click', (e) => {
        const d = e.target.closest('.wd-dado');
        if (!d) return;
        const r = tirar(d.dataset.tirada || '');
        if (r) aviso(`<strong>${esc(d.dataset.tirada)}</strong> → ${esc(r.detalle)} = <b>${r.total}</b>`);
    });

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
        el.scrollIntoView({ block: 'start' });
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

    let ultimaVista = '';
    async function router() {
        const partes = (location.hash || '#/').split('/');
        const [, cat = '', id = '', marca = ''] = partes;
        const vista = `${cat}/${id}`;
        const conMarca = Boolean(CAT[cat] && id && marca);
        // Mismo artículo con otra ancla: solo se desplaza.
        if (conMarca && vista === ultimaVista && irAncla(marca)) return;
        try {
            if (cat !== 'biblioteca' && (cat || !boot.lector)) await cargarPrivadas();
            if (cat === 'p') await vistaPrivada(id, marca, partes[4] === 'editar');
            else if (cat === 'nueva') await vistaPrivada(id, '', true);
            else if (cat === 'biblioteca') await vistaBiblioteca();
            else if (cat === 'buscar') {
                const t = decodeURIComponent(id || '');
                if ($q.value !== t) $q.value = t;
                await vistaBuscar(t);
            } else if (!cat && boot.lector) await vistaBiblioteca();
            else if (!cat) await vistaInicio();
            else if (cat === 'conjuros') await (id ? vistaConjuro(id) : vistaConjuros());
            else if (cat === 'clases') await (id ? vistaClase(id) : vistaClases());
            else if (['razas', 'trasfondos', 'dotes'].includes(cat)) await vistaSimple(cat, id);
            else if (cat === 'objetos') await (id ? vistaObjeto(id) : vistaObjetos());
            else if (cat === 'monstruos') await (id ? vistaMonstruo(id) : vistaMonstruos());
            else if (cat === 'reglas') await vistaReglas(id);
            else if (cat === 'varios') await vistaVarios();
            else await vistaInicio();
            if (boot.lector && CAT[cat] && !id && [...privadas.values()].some(e => e.cat === cat)) {
                const a = document.createElement('a');
                a.className = 'wd-btn bf-acceso'; a.href = '#/biblioteca';
                a.textContent = 'Ver ' + CAT[cat].n.toLowerCase() + ' en la biblioteca del gremio';
                a.onclick = () => Object.assign(filtros, {cat,grupo:'',busca:'',pagina:0});
                $vista.prepend(a);
            }
            anclarTitulos($vista);
        } catch (err) {
            console.error(err);
            error('No pude abrir esta parte del compendio. Revisa tu conexión e inténtalo de nuevo.');
        }
        ultimaVista = vista;
        if (cat === 'buscar') return;
        if (!(conMarca && irAncla(marca))) window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', router);
    router();
})();
