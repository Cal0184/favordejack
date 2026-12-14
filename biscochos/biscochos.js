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
        return `<article class="bis-note bis-tipo-${esc(n.tipo)}">
            ${cabeza}
            <header class="bis-note-head">
                <span class="bis-stamp" title="${esc(t.nombre)}"><span aria-hidden="true">${esc(t.icono)}</span> ${esc(t.nombre)}</span>
                ${marcas}
                <time datetime="${esc(n.creada)}">${esc(fecha(n.creada))}</time>
            </header>
            ${n.titulo ? `<h3>${esc(n.titulo)}</h3>` : ''}
            <p class="bis-note-text">${esc(n.texto)}</p>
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

    /* ---------- Solo el DM ---------- */
    const dlg = $('#bis-dlg');
    let editando = 0;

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

    cargar();
})();
