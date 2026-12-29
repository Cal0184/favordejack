/* Hub · Favor de Jack: música, pestañas y ventana de tiendas. Sin dependencias. */
(() => {
    'use strict';
    const $ = (s, r = document) => r.querySelector(s);
    const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
    const reducido = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* ───── Música (misma preferencia de volumen que antes: bonfyr.musica.volumen) ───── */
    (() => {
        const caja = $('#hub-musica');
        const track = $('#guild-track');
        if (!caja || !track) return;
        const play = $('#guild-music');
        const slider = $('#guild-volume');
        const mute = $('#guild-mute');
        const salida = $('#guild-volume-n');
        const estado = $('#guild-audio-status');
        const CLAVE = 'bonfyr.musica.volumen';
        let guardado = 22;
        try {
            const crudo = localStorage.getItem(CLAVE);
            const v = Number(crudo);
            if (crudo !== null && v >= 0 && v <= 100) guardado = v;
        } catch (e) {}
        let previo = guardado || 22;
        const aplicar = (v, guardar = true) => {
            v = Math.max(0, Math.min(100, Math.round(v)));
            track.volume = v / 100;
            slider.value = String(v);
            slider.style.setProperty('--vol', v + '%');
            salida.textContent = v + '%';
            caja.classList.toggle('is-mudo', v === 0);
            mute.setAttribute('aria-label', v === 0 ? 'Quitar silencio' : 'Silenciar');
            mute.title = v === 0 ? 'Quitar silencio' : 'Silenciar';
            if (v > 0) previo = v;
            if (guardar) { try { localStorage.setItem(CLAVE, String(v)); } catch (e) {} }
        };
        aplicar(guardado, false);
        slider.addEventListener('input', () => aplicar(Number(slider.value)));
        mute.addEventListener('click', () => aplicar(track.volume > 0 ? 0 : previo));
        const pintar = () => {
            const sonando = !track.paused;
            caja.classList.toggle('is-sonando', sonando);
            play.setAttribute('aria-pressed', sonando ? 'true' : 'false');
            play.setAttribute('aria-label', sonando ? 'Pausar música' : 'Reproducir música');
            play.title = sonando ? 'Pausar música' : 'Reproducir música';
        };
        track.addEventListener('playing', pintar);
        track.addEventListener('pause', pintar);
        pintar();
        play.addEventListener('click', async () => {
            estado.textContent = '';
            if (!track.paused) { track.pause(); return; }
            try { await track.play(); } catch (e) { estado.textContent = 'No se pudo reproducir la canción.'; }
        });
    })();

    /* ───── Rango junto al nombre (la barra común solo marca «Admin») ───── */
    (() => {
        const nombre = $('.favor-account-name');
        const rango = $('.favor-popover-head small');
        if (nombre && rango && !nombre.textContent.includes('·')) nombre.textContent += ' · ' + rango.textContent.trim();
    })();

    /* ───── Pestañas ───── */
    (() => {
        const lista = $('.hub-pestanas-lista');
        if (!lista) return;
        const tabs = $$('.hub-pestana', lista);
        const indicador = $('.hub-pestanas-indicador', lista);
        const CLAVE = 'bonfyr.hub.seccion';

        const moverIndicador = (tab, animar) => {
            if (!indicador || !tab) return;
            const ancho = tab.offsetWidth * 0.82;
            indicador.classList.toggle('sin-transicion', !animar);
            indicador.style.setProperty('--w', ancho + 'px');
            indicador.style.setProperty('--x', (tab.offsetLeft + (tab.offsetWidth - ancho) / 2) + 'px');
            if (!animar) { void indicador.offsetWidth; indicador.classList.remove('sin-transicion'); }
            indicador.classList.add('is-listo');
        };
        const activa = () => tabs.find(t => t.getAttribute('aria-selected') === 'true') || tabs[0];

        const elegir = (tab, { foco = false, animar = true } = {}) => {
            tabs.forEach(t => {
                const on = t === tab;
                t.setAttribute('aria-selected', on ? 'true' : 'false');
                t.tabIndex = on ? 0 : -1;
                const panel = document.getElementById(t.getAttribute('aria-controls'));
                if (panel) panel.classList.toggle('is-activo', on);
            });
            moverIndicador(tab, animar);
            if (foco) tab.focus();
            try { sessionStorage.setItem(CLAVE, tab.dataset.seccion); } catch (e) {}
            if (animar && !reducido()) {
                tab.classList.remove('is-destello');
                void tab.offsetWidth;
                tab.classList.add('is-destello');
            }
        };

        tabs.forEach(t => {
            t.addEventListener('click', () => { if (t.getAttribute('aria-selected') !== 'true') elegir(t); });
            t.addEventListener('animationend', () => t.classList.remove('is-destello'));
        });
        lista.addEventListener('keydown', (e) => {
            const i = tabs.indexOf(document.activeElement);
            if (i < 0) return;
            let n = null;
            if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
            else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
            else if (e.key === 'Home') n = 0;
            else if (e.key === 'End') n = tabs.length - 1;
            if (n === null) return;
            e.preventDefault();
            elegir(tabs[n], { foco: true });
        });

        // Al cargar, el script en línea ya marcó la pestaña guardada; aquí solo se coloca el indicador.
        const colocar = () => moverIndicador(activa(), false);
        colocar();
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(colocar);
        let rq = 0;
        window.addEventListener('resize', () => { cancelAnimationFrame(rq); rq = requestAnimationFrame(colocar); });
        // Enlaces del tipo «/#gremio» dentro de la misma página.
        window.addEventListener('hashchange', () => {
            const t = tabs.find(x => x.dataset.seccion === location.hash.slice(1));
            if (t) elegir(t);
        });
        // Volver con «atrás» desde otro módulo (página restaurada de la caché del navegador).
        window.addEventListener('pageshow', (e) => {
            if (!e.persisted) return;
            let s = '';
            try { s = sessionStorage.getItem(CLAVE) || ''; } catch (err) {}
            const t = tabs.find(x => x.dataset.seccion === s);
            if (t) elegir(t, { animar: false });
        });
    })();

    /* ───── Ventana «Tiendas» ───── */
    (() => {
        const dialogo = $('#hub-tiendas');
        if (!dialogo) return;
        const lista = $('#hub-tiendas-lista');
        const buscar = $('#hub-tiendas-buscar');
        const cuenta = $('#hub-tiendas-cuenta');
        const vacio = $('#hub-tiendas-vacio');
        let tiendas = [];
        try { tiendas = JSON.parse($('#hub-tiendas-datos').textContent || '[]'); } catch (e) { tiendas = []; }
        const normal = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        let pintado = false;
        let origen = null;

        // La lista (y sus retratos) se crea la primera vez que se abre la ventana.
        const pintar = () => {
            if (pintado) return;
            pintado = true;
            const frag = document.createDocumentFragment();
            tiendas.forEach(t => {
                const li = document.createElement('li');
                li.dataset.busca = normal([t.nombre, t.especialidad, (t.vendedores || []).join(' ')].join(' '));
                const a = document.createElement('a');
                a.className = 'hub-tienda';
                a.href = t.url;
                const retrato = document.createElement('span');
                retrato.className = 'hub-tienda-retrato';
                retrato.setAttribute('aria-hidden', 'true');
                const inicial = (t.nombre || '?').replace(/^(el|la|los|las)\s+/i, '').charAt(0).toUpperCase();
                if (t.imagen) {
                    const img = document.createElement('img');
                    img.src = t.imagen;
                    img.alt = '';
                    img.loading = 'lazy';
                    img.decoding = 'async';
                    img.width = 58; img.height = 58;
                    img.addEventListener('error', () => { img.remove(); retrato.textContent = inicial; });
                    retrato.appendChild(img);
                } else {
                    retrato.textContent = inicial;
                }
                const texto = document.createElement('span');
                const nombre = document.createElement('span');
                nombre.className = 'hub-tienda-nombre';
                nombre.textContent = t.nombre;
                texto.appendChild(nombre);
                if (t.especialidad || (t.vendedores || []).length) {
                    const esp = document.createElement('span');
                    esp.className = 'hub-tienda-esp';
                    esp.textContent = t.especialidad || '';
                    if ((t.vendedores || []).length) {
                        const sm = document.createElement('small');
                        sm.textContent = (t.especialidad ? ' · ' : '') + t.vendedores.join(' y ');
                        esp.appendChild(sm);
                    }
                    texto.appendChild(esp);
                }
                const ir = document.createElement('span');
                ir.className = 'hub-tienda-ir';
                ir.setAttribute('aria-hidden', 'true');
                const b = document.createElement('b');
                b.textContent = 'Entrar';
                ir.append(b, document.createTextNode('›'));
                a.append(retrato, texto, ir);
                li.appendChild(a);
                frag.appendChild(li);
            });
            lista.appendChild(frag);
        };

        const filtrar = () => {
            const q = normal(buscar.value).trim();
            const partes = q.split(/\s+/).filter(Boolean);
            let n = 0;
            $$('li', lista).forEach(li => {
                const ok = partes.every(p => li.dataset.busca.includes(p));
                li.hidden = !ok;
                if (ok) n++;
            });
            vacio.hidden = n > 0;
            cuenta.textContent = n === 1 ? '1 establecimiento' : n + ' establecimientos';
        };

        const abrir = (boton) => {
            origen = boton || document.activeElement;
            pintar();
            buscar.value = '';
            filtrar();
            document.documentElement.classList.add('hub-modal-abierto');
            dialogo.classList.remove('is-cerrando');
            dialogo.showModal();
            lista.scrollTop = 0;
            // En pantallas táctiles no se abre el teclado de golpe: el foco va al primer comercio.
            if (window.matchMedia('(pointer: coarse)').matches) { const p = $('.hub-tienda', lista); (p || buscar).focus({ preventScroll: true }); }
            else buscar.focus();
        };
        const terminar = () => {
            dialogo.classList.remove('is-cerrando');
            if (dialogo.open) dialogo.close();
        };
        const cerrar = () => {
            if (!dialogo.open || dialogo.classList.contains('is-cerrando')) return;
            if (reducido()) { terminar(); return; }
            dialogo.classList.add('is-cerrando');
            setTimeout(terminar, 190);
        };

        $$('[data-modal="tiendas"]').forEach(b => b.addEventListener('click', () => abrir(b)));
        buscar.addEventListener('input', filtrar);
        dialogo.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(); }); // Escape
        dialogo.addEventListener('click', (e) => { if (e.target === dialogo || e.target.closest('[data-cerrar]')) cerrar(); }); // clic fuera o X
        dialogo.addEventListener('close', () => {
            document.documentElement.classList.remove('hub-modal-abierto');
            if (origen && typeof origen.focus === 'function') origen.focus({ preventScroll: true });
        });
        buscar.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const primera = $$('li', lista).find(li => !li.hidden);
                if (primera) { e.preventDefault(); location.href = $('a', primera).href; }
            }
        });
    })();
})();
