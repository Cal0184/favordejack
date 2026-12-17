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

    /* -------------------------------------------------------------- categorías */
    const CATS = [
        { id: 'conjuros', n: 'Conjuros', d: 'Los 319 conjuros del SRD, con filtros por clase, nivel y escuela.', icono: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z' },
        { id: 'clases', n: 'Clases', d: 'Las 12 clases con sus rasgos por nivel y el índice de subclases.', icono: 'M4 20l7-7M9 4l11 11-3 3L6 7zM14 4l6 6' },
        { id: 'razas', n: 'Razas y linajes', d: 'Las razas del SRD con sus subrazas y el índice de linajes.', icono: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6' },
        { id: 'trasfondos', n: 'Trasfondos', d: 'Trasfondos de personaje.', icono: 'M5 4h11l3 3v13H5zM9 10h6M9 14h6' },
        { id: 'dotes', n: 'Dotes', d: 'Dotes generales y raciales.', icono: 'M12 3l3 6 6 1-4.5 4 1 6L12 17l-5.5 3 1-6L3 10l6-1z' },
        { id: 'objetos', n: 'Objetos mágicos', d: 'Unos 240 objetos mágicos, por tipo y rareza.', icono: 'M12 3l7 6-7 12L5 9zM5 9h14M9 9l3 12 3-12' },
        { id: 'reglas', n: 'Reglas', d: 'Combate, magia, condiciones, equipo y herramientas del DM.', icono: 'M12 3v18M7 21h10M5 7h14M5 7l-3 6h6zM19 7l-3 6h6z' },
        { id: 'varios', n: 'Varios', d: 'Compañeros y otras secciones de la wiki.', icono: 'M4 6h16M4 12h16M4 18h10' },
    ];
    const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));
    const BIBLIO = { id: 'biblioteca', n: 'Mi biblioteca', icono: 'M6 3h9l3 3v15H6zM9 3v6l2-1.5L13 9V3' };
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
        if (['razas', 'trasfondos', 'dotes', 'objetos'].includes(cat)) return d.srd;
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
        $tabs.innerHTML = (boot.admin ? [...CATS, BIBLIO] : CATS).map((c) => `<a href="#/${c.id}"${c.id === actual ? ' aria-current="page"' : ''}>${svg(c.icono)}<span>${esc(c.n)}</span></a>`).join('');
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
        if (!boot.admin || !x.id) return `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.n)}</a>${sub}</li>`;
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
                ? 'Fuera del SRD. Abre una entrada para guardar en tu biblioteca privada el texto de tu libro y su traducción (solo tú la ves). ↗ abre la wiki.'
                : 'Fuera del SRD: cada nombre abre la página original (en inglés).'}</p>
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
            ordenado como <em>dnd5e.wikidot.com</em>. Lo que pertenece a otros libros aparece como índice con enlace a la wiki original.</p>
            <div class="wd-cartas">${CATS.map((c) => `<a class="wd-carta" href="#/${c.id}">
                <span class="wd-carta-icono">${svg(c.icono)}</span>
                <span class="wd-carta-txt"><strong>${esc(c.n)}</strong><small>${esc(c.d)}</small></span>
                <span class="wd-carta-num" data-num="${c.id}"></span></a>`).join('')}</div></div>`;
        // Cuentas sin bloquear la portada.
        CATS.forEach((c) => cargar(c.id).then((d) => {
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

    async function vistaClase(id, ancla) {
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
        if (ancla) {
            const el = document.getElementById(ancla);
            if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('wd-resalte'); return true; }
        }
        return false;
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
        if (!boot.admin) return Promise.resolve();
        if (!listaCargada || forzar) {
            listaCargada = api('lista').then((d) => {
                privadas.clear();
                d.entradas.forEach((e) => privadas.set(`${e.cat}/${e.id}`, e));
            }).catch((e) => { listaCargada = null; console.error(e); });
        }
        return listaCargada;
    }
    // Entradas privadas creadas a mano (sin página en el índice de la wiki) + botón «Nueva».
    function extrasPrivadas(cat) {
        if (!boot.admin) return '';
        const propias = [...privadas.values()].filter((e) => e.cat === cat && !refIndice.has(`${cat}/${e.id}`));
        return `<section class="wd-indice wd-privado"><h2>Tu biblioteca · ${esc(CAT[cat].n)}</h2>
            <p class="wd-nota">Entradas que agregaste tú (solo las ve tu cuenta de admin).</p>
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

    async function vistaBiblioteca() {
        pestañas('biblioteca'); titulo('Mi biblioteca');
        if (!boot.admin) return error('Esta sección es solo para el administrador.');
        await cargarPrivadas(true);
        const xs = [...privadas.values()];
        const porCat = new Map();
        xs.forEach((e) => { if (!porCat.has(e.cat)) porCat.set(e.cat, []); porCat.get(e.cat).push(e); });
        $vista.innerHTML = `${migas([['Mi biblioteca']])}
            <p class="wd-intro">Tu biblioteca privada: textos de tus libros y sus traducciones. Solo tu cuenta de admin la ve; los jugadores no la ven ni la buscan.
            Se guarda en el servidor (carpeta <code>wikidot/privado/</code>) y viaja en «Exportar todo», nunca en GitHub.</p>
            <p><strong>${xs.length}</strong> entradas · <strong>${xs.filter((e) => e.traducida).length}</strong> traducidas</p>
            <div class="wd-chips">${CATS.map((c) => `<a class="wd-btn" href="#/nueva/${c.id}">+ ${esc(c.n)}</a>`).join('')}</div>
            ${xs.length ? [...porCat].map(([cat, es]) => `<h2 class="wd-subt">${esc(CAT[cat].n)} <small>${es.length}</small></h2>
                <div class="wd-tabla"><table class="wd-lista"><thead><tr><th>Entrada</th><th>Libro</th><th>Estado</th><th>Actualizada</th></tr></thead><tbody>
                ${es.map((e) => `<tr><td><a href="#/p/${cat}/${esc(e.id)}">${esc(e.n)}</a>${e.en && e.en !== e.n ? ` <small>${esc(e.en)}</small>` : ''}</td>
                    <td>${esc(e.libro)}${e.pagina ? ', p. ' + esc(e.pagina) : ''}</td><td>${e.traducida ? 'Traducida' : 'Solo original'}</td>
                    <td>${esc((e.actualizado || '').slice(0, 10))}</td></tr>`).join('')}</tbody></table></div>`).join('')
                : '<p class="wd-vacio">Todavía no guardas nada. Abre cualquier entrada del índice (subclases, razas, dotes…) o usa «+ Nueva».</p>'}`;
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
        if (!boot.admin) return error('Esta sección es solo para el administrador.');
        if (!CAT[cat]) return error('Categoría no válida.');
        pestañas(cat);
        const [ref, d] = await Promise.all([id ? buscarRef(cat, id) : null, id ? api('leer', { cat, id }) : { entrada: null }]);
        const e = d.entrada;
        const nombre = e ? e.n : ref ? ref.n : 'Nueva entrada';
        titulo(nombre);
        const volver = [[CAT[cat].n, '#/' + cat]];
        if (e && !editar) {
            $vista.innerHTML = `${migas([...volver, [e.n]])}
                <article class="wd-ficha">
                    <header><h2>${esc(e.n)}</h2>${e.en ? `<p class="wd-en">${esc(e.en)}</p>` : ''}
                    <p class="wd-linea">${e.libro ? `Fuente: <cite>${esc(e.libro)}</cite>${e.pagina ? `, p. ${esc(e.pagina)}` : ''}` : 'Fuente sin indicar'} · <span class="wd-tag">Privada</span></p></header>
                    ${e.traduccion.trim() ? `<div class="wd-texto">${formato(e.traduccion)}</div>` : '<p class="wd-vacio">Aún no hay traducción.</p>'}
                    ${e.original.trim() ? `<details class="wd-original"${e.traduccion.trim() ? '' : ' open'}><summary>Texto original</summary><div class="wd-texto">${formato(e.original)}</div></details>` : ''}
                    ${e.notas.trim() ? `<aside class="wd-notas"><strong>Notas del DM</strong><div class="wd-texto">${formato(e.notas)}</div></aside>` : ''}
                    <footer class="wd-acciones"><a class="wd-btn" href="#/p/${cat}/${esc(e.id)}/editar">Editar</a>
                        ${e.url || (ref && ref.url) ? enlaceOriginal(e.url || ref.url) : ''}
                        <button type="button" class="wd-btn wd-btn-peligro" id="wd-borrar">Mover a la papelera</button>
                        <small>Actualizada ${esc((e.actualizado || '').slice(0, 16).replace('T', ' '))}</small></footer>
                </article>`;
            document.getElementById('wd-borrar').addEventListener('click', async () => {
                if (!confirm(`¿Mover «${e.n}» a la papelera? Se puede recuperar desde la carpeta wikidot/privado/_papelera/ del servidor.`)) return;
                try { await api('borrar', { cat, id: e.id }); await cargarPrivadas(true); location.hash = '#/biblioteca'; } catch (err) { aviso(esc(err.message)); }
            });
            return;
        }
        const v = e || { n: ref ? ref.n : '', en: ref ? ref.en : '', grupo: ref ? ref.grupo : '', libro: '', pagina: '', original: '', traduccion: '', notas: '', url: ref ? ref.url : '' };
        $vista.innerHTML = `${migas([...volver, [e ? `Editar ${e.n}` : nombre]])}
            <form class="wd-ficha wd-editor" id="wd-form">
                <header><h2>${e ? 'Editar entrada' : 'Nueva entrada'}</h2><p class="wd-linea">${esc(CAT[cat].n)} · privada, solo para tu cuenta</p>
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
    const BUSCABLES = ['conjuros', 'objetos', 'reglas', 'clases', 'razas', 'trasfondos', 'dotes'];
    async function vistaBuscar(texto) {
        pestañas('');
        titulo('Buscar');
        const t = norm(texto.trim());
        if (t.length < 2) { $vista.innerHTML = '<p class="wd-vacio">Escribe al menos dos letras.</p>'; return; }
        const datos = await Promise.all(BUSCABLES.map((c) => cargar(c).catch(() => null)));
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
            extra.forEach((x) => { if (norm(x.n).includes(t) || norm(x.en).includes(t)) res.push({ cat, x, p: 3, ext: true }); });
        });
        privadas.forEach((e) => { if (norm(e.n).includes(t) || norm(e.en).includes(t)) res.push({ cat: e.cat, x: e, p: 1, priv: true }); });
        res.sort((a, b) => a.p - b.p || a.x.n.localeCompare(b.x.n, 'es'));
        const top = res.slice(0, 80);
        $vista.innerHTML = `${migas([[`Buscar «${texto.trim()}»`]])}
            ${top.length ? `<p class="wd-cuenta">${res.length} resultados${res.length > 80 ? ' (se muestran 80)' : ''}</p><ul class="wd-resultados">${top.map(({ cat, x, ext, priv }) => priv
                ? `<li><a href="#/p/${cat}/${esc(x.id)}">${esc(x.n)}</a> <span class="wd-tag">${esc(CAT[cat].n)} · tu biblioteca</span></li>`
                : ext && boot.admin && x.id
                ? `<li><a href="#/p/${cat}/${esc(x.id)}">${esc(x.n)}</a> <span class="wd-tag">${esc(CAT[cat].n)} · índice</span></li>`
                : ext
                ? `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.n)}</a> <span class="wd-tag">${esc(CAT[cat].n)} · wiki ↗</span></li>`
                : `<li><a href="#/${cat}/${esc(x.id)}">${esc(x.n)}</a> <span class="wd-tag">${esc(CAT[cat].n)}</span>${x.nivel !== undefined ? ` <small>${esc(NIVEL(x.nivel))}</small>` : ''}${x.rareza ? ` <small>${esc(x.rareza)}</small>` : ''}</li>`).join('')}</ul>`
                : '<p class="wd-vacio">Sin resultados.</p>'}`;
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

    let ultimaVista = '';
    async function router() {
        const partes = (location.hash || '#/').split('/');
        const [, cat = '', id = '', ancla = ''] = partes;
        const vista = `${cat}/${id}`;
        try {
            await cargarPrivadas();
            if (cat === 'p') await vistaPrivada(id, ancla, partes[4] === 'editar');
            else if (cat === 'nueva') await vistaPrivada(id, '', true);
            else if (cat === 'biblioteca') await vistaBiblioteca();
            else if (cat === 'buscar') {
                const t = decodeURIComponent(id || '');
                if ($q.value !== t) $q.value = t;
                await vistaBuscar(t);
            } else if (!cat) await vistaInicio();
            else if (cat === 'conjuros') await (id ? vistaConjuro(id) : vistaConjuros());
            else if (cat === 'clases') {
                if (id && vista === ultimaVista && ancla) {
                    const el = document.getElementById(ancla);
                    if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('wd-resalte'); return; }
                }
                ultimaVista = vista;
                const enAncla = id ? await vistaClase(id, ancla) : (await vistaClases(), false);
                if (!enAncla) window.scrollTo(0, 0);
                return;
            } else if (['razas', 'trasfondos', 'dotes'].includes(cat)) await vistaSimple(cat, id);
            else if (cat === 'objetos') await (id ? vistaObjeto(id) : vistaObjetos());
            else if (cat === 'reglas') await vistaReglas(id);
            else if (cat === 'varios') await vistaVarios();
            else await vistaInicio();
        } catch (err) {
            console.error(err);
            error('No pude abrir esta parte del compendio. Revisa tu conexión e inténtalo de nuevo.');
        }
        ultimaVista = vista;
        if (cat !== 'buscar') window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', router);
    router();
})();
