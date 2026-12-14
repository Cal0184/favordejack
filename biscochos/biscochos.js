/* Las notas de Biscochos: índice de personajes + hoja con sus notas. */
(() => {
    'use strict';
    const B = window.BISCOCHOS || {};
    const $ = (s) => document.querySelector(s);
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const tipos = Object.fromEntries((B.tipos || []).map((t) => [t.id, t]));
    const visNombre = Object.fromEntries((B.visibilidades || []).map((v) => [v.id, v.nombre]));

    const state = { personajes: [], porId: {}, notas: [], actual: '', filtro: '' };
    const index = $('#bis-index');
    const sheet = $('#bis-sheet');
    const toast = $('#bis-toast');
    let toastTimer = 0;

    function avisar(texto) {
        if (!toast) return;
        toast.textContent = texto;
        toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
    }

    function fecha(s) {
        const d = new Date(String(s).replace(' ', 'T'));
        if (Number.isNaN(d.getTime())) return '';
        return d.toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
    }

    function inicial(nombre) { return esc(String(nombre || '?').trim().charAt(0).toUpperCase() || '?'); }

    function retrato(p, clase) {
        if (p && p.imagen) return `<img class="${clase}" src="${esc(p.imagen)}" alt="" loading="lazy">`;
        return `<span class="${clase} bis-noimg" aria-hidden="true">${inicial(p ? p.nombre : '?')}</span>`;
    }

    function cuenta(id) { return state.notas.filter((n) => n.personaje === id).length; }

    function pintarIndice() {
        const f = state.filtro.toLowerCase();
        // Para un jugador, el índice muestra solo los personajes con notas visibles
        // (y los suyos); el DM ve a todos para poder escribir sobre cualquiera.
        const lista = state.personajes.filter((p) => (B.admin || p.mio || cuenta(p.id) > 0) && (!f || p.nombre.toLowerCase().includes(f)));
        const total = state.notas.length;
        let html = `<li><button type="button" class="bis-entry${state.actual === '' ? ' is-on' : ''}" data-id="">
            <span class="bis-entry-ico bis-noimg" aria-hidden="true">✒</span>
            <span class="bis-entry-name">Últimas notas</span><span class="bis-count">${total}</span></button></li>`;
        html += lista.map((p) => {
            const n = cuenta(p.id);
            return `<li><button type="button" class="bis-entry${state.actual === p.id ? ' is-on' : ''}${p.estado !== 'Activo' ? ' is-faded' : ''}" data-id="${esc(p.id)}">
                ${retrato(p, 'bis-entry-ico')}
                <span class="bis-entry-name">${esc(p.nombre)}${p.mio ? ' <em class="bis-mine">tuyo</em>' : ''}</span>
                <span class="bis-count${n ? '' : ' is-zero'}">${n}</span></button></li>`;
        }).join('');
        if (!lista.length && f) html += '<li class="bis-empty-index">Ningún personaje con ese nombre.</li>';
        index.innerHTML = html;
    }

    function pintarNota(n, conPersonaje) {
        const t = tipos[n.tipo] || { nombre: 'Nota', icono: '✒' };
        const p = state.porId[n.personaje];
        const cabeza = conPersonaje
            ? `<button type="button" class="bis-note-who" data-id="${esc(n.personaje)}">${retrato(p, 'bis-note-face')}<span>${esc(p ? p.nombre : 'Personaje desconocido')}</span></button>`
            : '';
        const marcas = B.admin
            ? `<span class="bis-vis bis-vis-${esc(n.visibilidad)}">${esc(visNombre[n.visibilidad] || '')}</span>`
            : (n.visibilidad === 'dueno' ? '<span class="bis-vis bis-vis-dueno">Solo para ti</span>' : '');
        const acciones = B.admin
            ? `<div class="bis-note-actions"><button type="button" class="bis-link" data-editar="${n.id}">Editar</button><button type="button" class="bis-link bis-danger" data-borrar="${n.id}">Arrancar hoja</button></div>`
            : '';
        const imgs = (n.imagenes || []).map((im) => `<button type="button" class="bis-img${im.dibujo ? ' is-drawing' : ''}" data-zoom="${esc(im.url)}" aria-label="${im.dibujo ? 'Ver dibujo' : 'Ver imagen'}">
                <img src="${esc(im.url)}" alt="" loading="lazy" style="aspect-ratio:${Number(im.ratio) || 1}"></button>`).join('');
        return `<article class="bis-note bis-tipo-${esc(n.tipo)} bis-pos-${esc(n.posicion || 'centro')}">
            ${cabeza}
            <header class="bis-note-head">
                <span class="bis-stamp" title="${esc(t.nombre)}"><span aria-hidden="true">${esc(t.icono)}</span> ${esc(t.nombre)}</span>
                ${marcas}
                <time datetime="${esc(n.creada)}">${esc(fecha(n.creada))}</time>
            </header>
            ${n.titulo ? `<h3>${esc(n.titulo)}</h3>` : ''}
            ${n.texto ? `<p class="bis-note-text">${esc(n.texto)}</p>` : ''}
            ${imgs ? `<div class="bis-note-imgs${(n.imagenes || []).length === 1 ? ' is-single' : ''}">${imgs}</div>` : ''}
            <footer class="bis-note-foot"><span class="bis-sign">— Biscochos</span>${n.editada ? `<small>corregida el ${esc(fecha(n.editada))}</small>` : ''}</footer>
            ${acciones}
        </article>`;
    }

    function pintarHoja(animar) {
        const id = state.actual;
        const p = state.porId[id];
        let html;
        if (!id) {
            const notas = state.notas.slice(0, 30);
            html = `<header class="bis-sheet-head"><h2>Últimas notas</h2><p>Lo más reciente que Biscochos ha escrito.</p></header>`;
            html += notas.length ? notas.map((n) => pintarNota(n, true)).join('')
                : `<p class="bis-blank">${B.admin ? 'El cuaderno está en blanco. Usa «Nueva nota» para escribir la primera.' : 'Biscochos todavía no ha escrito nada que puedas leer.'}</p>`;
        } else {
            const notas = state.notas.filter((n) => n.personaje === id);
            html = `<header class="bis-sheet-head bis-sheet-person">${retrato(p, 'bis-sheet-face')}<div><h2>${esc(p ? p.nombre : '')}</h2>
                <p>${esc(p ? p.estado : '')}${B.admin && p && p.duenoNombre ? ' · de ' + esc(p.duenoNombre) : ''}</p></div>
                ${B.admin ? `<button type="button" class="bis-btn" data-nueva="${esc(id)}">＋ Nota sobre ${esc(p ? p.nombre : '')}</button>` : ''}</header>`;
            html += notas.length ? notas.map((n) => pintarNota(n, false)).join('')
                : '<p class="bis-blank">Biscochos aún no ha escrito sobre este personaje.</p>';
        }
        sheet.innerHTML = html;
        if (animar && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            sheet.classList.remove('is-turning');
            void sheet.offsetWidth; // reinicia la animación de pasar la hoja
            sheet.classList.add('is-turning');
        }
    }

    function abrir(id) {
        if (state.actual === id) return;
        state.actual = id;
        pintarIndice();
        pintarHoja(true);
        if (window.matchMedia('(max-width: 820px)').matches) sheet.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    async function cargar() {
        try {
            const r = await fetch(`${B.api}?action=notas`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
            const j = await r.json();
            if (!j.ok) throw new Error(j.error || 'No pude abrir el cuaderno.');
            state.personajes = j.personajes || [];
            state.porId = Object.fromEntries(state.personajes.map((p) => [p.id, p]));
            state.notas = j.notas || [];
            if (state.actual && !state.porId[state.actual]) state.actual = '';
            pintarIndice();
            pintarHoja(false);
        } catch (e) {
            sheet.innerHTML = `<p class="bis-blank bis-error">${esc(e.message)}</p>`;
        }
    }

    index.addEventListener('click', (e) => {
        const b = e.target.closest('[data-id]');
        if (b) abrir(b.dataset.id);
    });
    sheet.addEventListener('click', (e) => {
        const zoom = e.target.closest('[data-zoom]');
        if (zoom) { ampliar(zoom.dataset.zoom); return; }
        const who = e.target.closest('.bis-note-who');
        if (who) { abrir(who.dataset.id); return; }
        const ed = e.target.closest('[data-editar]');
        if (ed) { formulario(state.notas.find((n) => n.id === Number(ed.dataset.editar))); return; }
        const bo = e.target.closest('[data-borrar]');
        if (bo) { borrar(Number(bo.dataset.borrar)); return; }
        const nu = e.target.closest('[data-nueva]');
        if (nu) formulario(null, nu.dataset.nueva);
    });
    $('#bis-buscar').addEventListener('input', (e) => { state.filtro = e.target.value.trim(); pintarIndice(); });

    /* ---------- Imagen ampliada ---------- */
    const lightbox = $('#bis-lightbox');
    function ampliar(url) {
        if (!lightbox) { window.open(url, '_blank', 'noopener'); return; }
        $('#bis-lightbox-img').src = url;
        lightbox.showModal();
    }
    if (lightbox) {
        $('#bis-lightbox-cerrar').addEventListener('click', () => lightbox.close());
        lightbox.addEventListener('click', (e) => { if (e.target === lightbox) lightbox.close(); });
    }

    /* ---------- Solo quien lleva el cuaderno (DM y escribas) ---------- */
    const dlg = $('#bis-dlg');
    let editando = 0;
    let adjuntos = []; // [{path, url, ratio, dibujo}] de la nota que se edita
    const maxImgs = Number(B.maxImagenes) || 6;

    function pintarAdjuntos() {
        const ul = $('#f-imagenes');
        ul.innerHTML = adjuntos.map((im, i) => `<li class="${im.dibujo ? 'is-drawing' : ''}"><img src="${esc(im.url)}" alt="">
            <button type="button" class="bis-thumb-x" data-quitar="${i}" aria-label="Quitar ${im.dibujo ? 'dibujo' : 'imagen'}">×</button></li>`).join('');
        const lleno = adjuntos.length >= maxImgs;
        $('#f-dibujar').disabled = lleno;
        $('#f-archivo').disabled = lleno;
    }

    async function subir(blob, nombre, dibujo) {
        const fd = new FormData();
        fd.append('action', 'imagen');
        fd.append('csrf', B.csrf);
        fd.append('dibujo', dibujo ? '1' : '');
        fd.append('imagen', blob, nombre);
        const r = await fetch(B.api, { method: 'POST', credentials: 'same-origin', body: fd, headers: { Accept: 'application/json' } });
        let j;
        try { j = await r.json(); } catch { throw new Error('La imagen no se pudo subir (¿pesa demasiado?).'); }
        if (!j.ok) throw new Error(j.error || 'La imagen no se pudo subir.');
        return j.imagen;
    }

    async function enviar(datos) {
        const r = await fetch(B.api, {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ ...datos, csrf: B.csrf }),
        });
        let j;
        try { j = await r.json(); } catch { throw new Error('El servidor no respondió bien. Inténtalo otra vez.'); }
        if (!j.ok) throw new Error(j.error || 'No se pudo guardar.');
        return j;
    }

    function formulario(nota, personaje) {
        if (!dlg) return;
        editando = nota ? nota.id : 0;
        $('#bis-dlg-title').textContent = nota ? 'Corregir nota' : 'Nueva nota';
        $('#f-personaje').innerHTML = state.personajes.map((p) => `<option value="${esc(p.id)}">${esc(p.nombre)}${p.estado !== 'Activo' ? ' (' + esc(p.estado) + ')' : ''}</option>`).join('');
        $('#f-tipo').innerHTML = (B.tipos || []).map((t) => `<option value="${esc(t.id)}">${esc(t.icono)} ${esc(t.nombre)}</option>`).join('');
        $('#f-vis').innerHTML = (B.visibilidades || []).map((v) => `<option value="${esc(v.id)}">${esc(v.nombre)}</option>`).join('');
        $('#f-personaje').value = nota ? nota.personaje : (personaje || state.actual || (state.personajes[0] || {}).id || '');
        $('#f-tipo').value = nota ? nota.tipo : 'observacion';
        $('#f-vis').value = nota ? nota.visibilidad : 'todos';
        $('#f-titulo').value = nota ? nota.titulo : '';
        $('#f-texto').value = nota ? nota.texto : '';
        const pos = nota ? (nota.posicion || 'centro') : 'centro';
        document.querySelectorAll('input[name="f-pos"]').forEach((r) => { r.checked = r.value === pos; });
        adjuntos = nota ? (nota.imagenes || []).map((im) => ({ ...im })) : [];
        pintarAdjuntos();
        $('#f-error').hidden = true;
        dlg.showModal();
        $('#f-texto').focus();
    }

    async function borrar(id) {
        const nota = state.notas.find((n) => n.id === id);
        if (!nota) return;
        const boton = sheet.querySelector(`[data-borrar="${id}"]`);
        // Confirmación en dos toques (sin ventanas emergentes del navegador).
        if (boton && boton.dataset.seguro !== '1') {
            boton.dataset.seguro = '1';
            boton.textContent = '¿Seguro? Toca otra vez';
            setTimeout(() => { if (boton.isConnected) { boton.dataset.seguro = ''; boton.textContent = 'Arrancar hoja'; } }, 4000);
            return;
        }
        try {
            await enviar({ action: 'borrar', id });
            avisar('Hoja arrancada del cuaderno.');
            await cargar();
        } catch (e) { avisar(e.message); }
    }

    if (dlg) {
        $('#bis-nueva').addEventListener('click', () => formulario(null));
        $('#f-cancelar').addEventListener('click', () => dlg.close());
        $('#bis-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const boton = $('#f-guardar');
            boton.disabled = true;
            try {
                const pid = $('#f-personaje').value;
                await enviar({
                    action: 'guardar', id: editando, personaje: pid,
                    tipo: $('#f-tipo').value, visibilidad: $('#f-vis').value,
                    titulo: $('#f-titulo').value, texto: $('#f-texto').value,
                    posicion: (document.querySelector('input[name="f-pos"]:checked') || {}).value || 'centro',
                    imagenes: JSON.stringify(adjuntos.map(({ path, ratio, dibujo }) => ({ path, ratio, dibujo }))),
                });
                dlg.close();
                avisar(editando ? 'Nota corregida.' : 'Biscochos anotó algo nuevo.');
                state.actual = pid;
                await cargar();
            } catch (err) {
                $('#f-error').textContent = err.message;
                $('#f-error').hidden = false;
            } finally {
                boton.disabled = false;
            }
        });
    }

    if (dlg) {
        $('#f-imagenes').addEventListener('click', (e) => {
            const x = e.target.closest('[data-quitar]');
            if (!x) return;
            adjuntos.splice(Number(x.dataset.quitar), 1);
            pintarAdjuntos();
        });
        $('#f-archivo').addEventListener('change', async (e) => {
            const files = [...e.target.files].slice(0, maxImgs - adjuntos.length);
            e.target.value = '';
            $('#f-error').hidden = true;
            for (const f of files) {
                try {
                    adjuntos.push(await subir(f, f.name, false));
                    pintarAdjuntos();
                } catch (err) {
                    $('#f-error').textContent = err.message;
                    $('#f-error').hidden = false;
                }
            }
        });
        $('#f-dibujar').addEventListener('click', () => abrirLienzo());
    }

    /* ---------- Lienzo para dibujar ---------- */
    const drawDlg = $('#bis-draw');
    const TINTAS = [['#1d1a2e', 'Tinta negra'], ['#5b3a1e', 'Sepia'], ['#8b2b20', 'Roja'], ['#24466e', 'Azul'], ['#3f5a2e', 'Verde'], ['#a07a2a', 'Dorada']];
    let lienzo; let ctx; let trazos = []; let actual = null; let tinta = TINTAS[0][0]; let borrador = false;

    function redibujar() {
        ctx.clearRect(0, 0, lienzo.width, lienzo.height);
        for (const t of trazos) dibujarTrazo(t);
    }
    function dibujarTrazo(t) {
        ctx.save();
        ctx.globalCompositeOperation = t.borrar ? 'destination-out' : 'source-over';
        ctx.strokeStyle = t.color;
        ctx.fillStyle = t.color;
        ctx.lineWidth = t.grosor;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const p = t.puntos;
        if (p.length === 1) {
            ctx.beginPath(); ctx.arc(p[0][0], p[0][1], t.grosor / 2, 0, Math.PI * 2); ctx.fill();
        } else {
            ctx.beginPath();
            ctx.moveTo(p[0][0], p[0][1]);
            for (let i = 1; i < p.length - 1; i++) {
                const mx = (p[i][0] + p[i + 1][0]) / 2; const my = (p[i][1] + p[i + 1][1]) / 2;
                ctx.quadraticCurveTo(p[i][0], p[i][1], mx, my);
            }
            ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
            ctx.stroke();
        }
        ctx.restore();
    }
    function punto(e) {
        const r = lienzo.getBoundingClientRect();
        return [(e.clientX - r.left) * (lienzo.width / r.width), (e.clientY - r.top) * (lienzo.height / r.height)];
    }
    function abrirLienzo() {
        if (!drawDlg) return;
        trazos = [];
        if (!lienzo) prepararLienzo();
        redibujar();
        $('#d-error').hidden = true;
        drawDlg.showModal();
    }
    function prepararLienzo() {
        lienzo = $('#d-lienzo');
        ctx = lienzo.getContext('2d');
        const cont = $('#d-tintas');
        cont.innerHTML = TINTAS.map(([c, n], i) => `<button type="button" class="bis-ink${i === 0 ? ' is-on' : ''}" role="radio" aria-checked="${i === 0}" aria-label="${esc(n)}" title="${esc(n)}" data-tinta="${c}" style="--ink:${c}"></button>`).join('');
        cont.addEventListener('click', (e) => {
            const b = e.target.closest('[data-tinta]');
            if (!b) return;
            tinta = b.dataset.tinta;
            borrador = false;
            $('#d-borrador').setAttribute('aria-pressed', 'false');
            cont.querySelectorAll('.bis-ink').forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-checked', String(x === b)); });
        });
        $('#d-borrador').addEventListener('click', (e) => {
            borrador = !borrador;
            e.currentTarget.setAttribute('aria-pressed', String(borrador));
        });
        $('#d-deshacer').addEventListener('click', () => { trazos.pop(); redibujar(); });
        $('#d-limpiar').addEventListener('click', () => { trazos = []; redibujar(); });
        $('#d-cancelar').addEventListener('click', () => drawDlg.close());
        lienzo.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            lienzo.setPointerCapture(e.pointerId);
            const g = Number($('#d-grosor').value) || 4;
            actual = { color: tinta, grosor: borrador ? g * 3 : g, borrar: borrador, puntos: [punto(e)] };
            trazos.push(actual);
            redibujar();
        });
        lienzo.addEventListener('pointermove', (e) => {
            if (!actual) return;
            const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
            for (const ev of evs) actual.puntos.push(punto(ev));
            redibujar();
        });
        const fin = () => { actual = null; };
        lienzo.addEventListener('pointerup', fin);
        lienzo.addEventListener('pointercancel', fin);
        $('#d-guardar').addEventListener('click', async () => {
            if (!trazos.some((t) => !t.borrar)) { drawDlg.close(); return; }
            const boton = $('#d-guardar');
            boton.disabled = true;
            try {
                const blob = await recortado();
                adjuntos.push(await subir(blob, 'dibujo.png', true));
                pintarAdjuntos();
                drawDlg.close();
            } catch (err) {
                $('#d-error').textContent = err.message;
                $('#d-error').hidden = false;
            } finally {
                boton.disabled = false;
            }
        });
    }
    /** El dibujo recortado a lo que tiene tinta (con un margen), en PNG transparente. */
    function recortado() {
        const { width: w, height: h } = lienzo;
        const px = ctx.getImageData(0, 0, w, h).data;
        let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
        for (let y = 0; y < h; y += 2) {
            for (let x = 0; x < w; x += 2) {
                if (px[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
            }
        }
        if (x1 < 0) { x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1; }
        const m = 24;
        x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
        const c = document.createElement('canvas');
        c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
        c.getContext('2d').drawImage(lienzo, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
        return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error('No pude preparar el dibujo.'))), 'image/png'));
    }

    cargar();
})();
