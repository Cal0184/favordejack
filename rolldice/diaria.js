// Tirada diaria de stats: 6 × (4d6 sin el menor, mínimo 8) + 1 reroll.
// Los dados los tira el servidor (diaria.php) y quedan guardados antes de
// verse aquí: esta página solo los anima y deja elegir el reroll.
(function () {
    'use strict';
    var cfg = window.FAVOR_DADOS || {};
    var boton = document.getElementById('diaria_boton');
    var nota = document.getElementById('diaria_nota');
    if (!boton) return;

    var estado = cfg.diaria || null; // estado inicial que manda el servidor
    var reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var COLORES = {
        rubi: ['#6a1a20', '#f6dc8c', '#4a0f14'],
        obsidiana: ['#17130f', '#efc66a', '#2b2118'],
        esmeralda: ['#1d4a37', '#f3e4b5', '#123325'],
        hueso: ['#e6d8bb', '#3b2414', '#c9b590']
    };
    // Cara que mira al frente → giro del cubo (1 delante, 6 detrás, 2 arriba, 5 abajo, 3 derecha, 4 izquierda).
    var GIRO = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
    var PUNTOS = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
    var CARAS = [['frente', 1], ['atras', 6], ['arriba', 2], ['abajo', 5], ['der', 3], ['izq', 4]];
    var NOMBRES = ['Primera', 'Segunda', 'Tercera', 'Cuarta', 'Quinta', 'Sexta'];

    var modal, tirada = null, elegido = null, ocupado = false, temporizador = 0;

    function esc(s) {
        return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
    }
    function espera(ms) { return new Promise(function (r) { setTimeout(r, reducido ? Math.min(ms, 60) : ms); }); }

    function sonar() {
        try {
            var a = new Audio('vendor/dados3d/sounds/dicehit/dicehit_plastic' + (1 + Math.floor(Math.random() * 7)) + '.mp3');
            a.volume = 0.45;
            a.play().catch(function () {});
        } catch (e) { /* sin sonido */ }
    }

    function pedir(datos) {
        var op = { credentials: 'same-origin', headers: { Accept: 'application/json' } };
        if (datos) {
            op.method = 'POST';
            op.headers['Content-Type'] = 'application/json';
            op.headers['X-CSRF-Token'] = cfg.csrf || '';
            op.body = JSON.stringify(datos);
        }
        return fetch(cfg.diariaApi || 'diaria.php', op).then(function (r) {
            return r.json().catch(function () { return { ok: false, error: 'Respuesta inesperada del servidor.' }; });
        });
    }

    // ---------- Botón ----------
    function restante(proxima) {
        var s = Math.max(0, Math.round(proxima - Date.now() / 1000));
        var h = Math.floor(s / 3600), m = Math.ceil((s % 3600) / 60);
        if (m === 60) { h++; m = 0; }
        return h > 0 ? h + ' h ' + m + ' min' : m + ' min';
    }
    function pintarBoton() {
        clearTimeout(temporizador);
        boton.classList.remove('diaria-pendiente');
        if (!cfg.csrf) { boton.disabled = true; nota.textContent = 'Entra con tu cuenta para lanzarla'; return; }
        if (!estado) { boton.disabled = true; nota.textContent = ''; return; }
        if (estado.pendiente) {
            boton.disabled = false;
            boton.classList.add('diaria-pendiente');
            nota.textContent = 'Te falta decidir el reroll';
            return;
        }
        boton.disabled = !estado.disponible;
        if (estado.disponible) { nota.textContent = 'Lista para hoy'; return; }
        nota.textContent = 'Usada hoy · vuelve en ' + restante(estado.proxima);
        // A medianoche de Chile se vuelve a preguntar al servidor (él decide).
        var ms = Math.max(5000, (estado.proxima - Date.now() / 1000) * 1000 + 2000);
        temporizador = setTimeout(refrescar, Math.min(ms, 60000));
    }
    function refrescar() {
        if (!cfg.csrf) return;
        pedir(null).then(function (r) { if (r && r.ok) { estado = r; pintarBoton(); } }).catch(function () {});
    }

    // ---------- Dados ----------
    function cubo(valor) {
        var col = COLORES[leerColor()] || COLORES.rubi;
        var html = '<div class="diaria-dado" style="--d-fondo:' + col[0] + ';--d-punto:' + col[1] + ';--d-borde:' + col[2] + '"><div class="diaria-cubo">';
        CARAS.forEach(function (c) {
            html += '<span class="diaria-cara diaria-' + c[0] + '">';
            for (var i = 1; i <= 9; i++) html += '<i' + (PUNTOS[c[1]].indexOf(i) >= 0 ? ' class="p"' : '') + '></i>';
            html += '</span>';
        });
        return html + '</div></div>';
    }
    function leerColor() {
        try { return JSON.parse(localStorage.getItem('favor-dados-color') || '"rubi"'); } catch (e) { return 'rubi'; }
    }
    function girar(el, valor, vueltas) {
        var g = GIRO[valor];
        var x = g[0] + 360 * vueltas[0], y = g[1] + 360 * vueltas[1];
        el.style.transform = 'rotateX(' + x + 'deg) rotateY(' + y + 'deg)';
    }

    function calculo(s) {
        var partes = [];
        s.dados.forEach(function (d, i) { if (i !== s.descartado) partes.push(d); });
        return partes.join(' + ') + ' = ' + s.suma + (s.subido ? ' → 8' : '');
    }

    // Anima una tirada en su casilla y deja el cálculo a la vista.
    function animar(casilla, s) {
        var zona = casilla.querySelector('.diaria-dados');
        zona.innerHTML = s.dados.map(cubo).join('');
        casilla.classList.add('rodando');
        var cubos = zona.querySelectorAll('.diaria-cubo');
        // Posición de salida al azar, sin transición.
        cubos.forEach(function (c) {
            c.style.transition = 'none';
            c.style.transform = 'rotateX(' + Math.floor(Math.random() * 360) + 'deg) rotateY(' + Math.floor(Math.random() * 360) + 'deg)';
        });
        void zona.offsetWidth;
        cubos.forEach(function (c, i) {
            c.style.transition = '';
            c.style.transitionDuration = reducido ? '0s' : (0.85 + i * 0.12) + 's';
            girar(c, s.dados[i], [2 + (i % 2), 2 + ((i + 1) % 2)]);
        });
        if (!reducido) setTimeout(sonar, 250);
        return espera(reducido ? 0 : 1300).then(function () {
            casilla.classList.remove('rodando');
            zona.querySelectorAll('.diaria-dado')[s.descartado].classList.add('fuera');
            casilla.querySelector('.diaria-calculo').innerHTML = esc(calculo(s)) + (s.subido ? ' <em>mínimo 8</em>' : '');
            var v = casilla.querySelector('.diaria-valor');
            v.textContent = s.valor;
            casilla.classList.add('lista');
            return espera(420);
        });
    }

    // Muestra una casilla ya resuelta (sin animación).
    function fijar(casilla, s) {
        var zona = casilla.querySelector('.diaria-dados');
        zona.innerHTML = s.dados.map(cubo).join('');
        zona.querySelectorAll('.diaria-cubo').forEach(function (c, i) { c.style.transition = 'none'; girar(c, s.dados[i], [0, 0]); });
        zona.querySelectorAll('.diaria-dado')[s.descartado].classList.add('fuera');
        casilla.querySelector('.diaria-calculo').innerHTML = esc(calculo(s)) + (s.subido ? ' <em>mínimo 8</em>' : '');
        casilla.querySelector('.diaria-valor').textContent = s.valor;
        casilla.classList.add('lista');
    }

    // ---------- Ventana ----------
    function casillaHtml(i, titulo) {
        return '<li class="diaria-casilla" data-i="' + i + '">' +
            '<span class="diaria-num">' + esc(titulo) + '</span>' +
            '<div class="diaria-dados"></div>' +
            '<span class="diaria-calculo"></span>' +
            '<b class="diaria-valor">·</b>' +
            '</li>';
    }
    function abrirVentana() {
        if (!modal) {
            modal = document.createElement('div');
            modal.className = 'diaria-modal';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.setAttribute('aria-labelledby', 'diaria_titulo');
            document.body.appendChild(modal);
            modal.addEventListener('click', function (ev) {
                if (ev.target === modal && !ocupado) cerrar();
            });
            document.addEventListener('keydown', function (ev) {
                if (ev.key === 'Escape' && modal.classList.contains('abierta') && !ocupado) cerrar();
            });
        }
        var lista = '';
        for (var i = 0; i < 6; i++) lista += casillaHtml(i, NOMBRES[i]);
        modal.innerHTML = '<div class="diaria-ventana">' +
            '<button type="button" class="diaria-cerrar" aria-label="Cerrar">×</button>' +
            '<p class="diaria-eyebrow">4d6 · sin el menor · mínimo 8</p>' +
            '<h2 id="diaria_titulo">Tirada diaria de stats</h2>' +
            '<ol class="diaria-lista">' + lista + '</ol>' +
            '<div class="diaria-reroll-zona" hidden><ol class="diaria-lista diaria-lista-reroll">' + casillaHtml('r', 'Reroll') + '</ol></div>' +
            '<div class="diaria-decision" aria-live="polite"></div>' +
            '</div>';
        modal.querySelector('.diaria-cerrar').addEventListener('click', function () { if (!ocupado) cerrar(); });
        document.body.classList.add('diaria-abierta');
        modal.classList.add('abierta');
        modal.querySelector('.diaria-cerrar').focus();
    }
    function cerrar() {
        if (!modal) return;
        modal.classList.remove('abierta');
        document.body.classList.remove('diaria-abierta');
        boton.focus();
    }
    function mensaje(html) { modal.querySelector('.diaria-decision').innerHTML = html; }

    function casillas() { return modal.querySelectorAll('.diaria-lista:not(.diaria-lista-reroll) .diaria-casilla'); }
    function casillaReroll() { return modal.querySelector('.diaria-lista-reroll .diaria-casilla'); }

    function mostrarDecision() {
        var r = tirada.reroll.valor;
        modal.classList.add('eligiendo');
        casillas().forEach(function (c) {
            c.setAttribute('role', 'button');
            c.tabIndex = 0;
            var i = +c.dataset.i;
            c.setAttribute('aria-label', 'Cambiar el ' + tirada.stats[i].valor + ' por el reroll ' + r);
            c.onclick = function () { marcar(i); };
            c.onkeydown = function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); marcar(i); } };
        });
        mensaje('<p class="diaria-pregunta">¿Usas el reroll <b>' + r + '</b>? Toca el valor que quieres cambiar, o quédate como estás.</p>' +
            '<div class="diaria-botones">' +
            '<button type="button" class="diaria-cambiar" disabled>Cambiar por el ' + r + '</button>' +
            '<button type="button" class="diaria-quedar">Quedarme con mis valores</button>' +
            '</div>');
        modal.querySelector('.diaria-cambiar').addEventListener('click', function () { if (elegido !== null) confirmar(elegido); });
        modal.querySelector('.diaria-quedar').addEventListener('click', function () { confirmar(null); });
    }
    function marcar(i) {
        if (ocupado) return;
        elegido = elegido === i ? null : i;
        casillas().forEach(function (c) {
            var sel = +c.dataset.i === elegido;
            c.classList.toggle('elegida', sel);
            c.setAttribute('aria-pressed', sel ? 'true' : 'false');
            c.querySelector('.diaria-valor').innerHTML = sel
                ? '<s>' + tirada.stats[+c.dataset.i].valor + '</s> ' + tirada.reroll.valor
                : String(tirada.stats[+c.dataset.i].valor);
        });
        var b = modal.querySelector('.diaria-cambiar');
        b.disabled = elegido === null;
        b.textContent = elegido === null ? 'Cambiar por el ' + tirada.reroll.valor
            : 'Cambiar el ' + tirada.stats[elegido].valor + ' por el ' + tirada.reroll.valor;
    }

    function confirmar(cambiar) {
        if (ocupado) return;
        ocupado = true;
        modal.querySelectorAll('.diaria-botones button').forEach(function (b) { b.disabled = true; });
        pedir({ accion: 'elegir', cambiar: cambiar }).then(function (r) {
            ocupado = false;
            if (!r.ok) {
                mensaje('<p class="diaria-error">' + esc(r.error || 'No se pudo guardar.') + '</p>');
                if (r.disponible !== undefined) { estado = r; pintarBoton(); }
                return;
            }
            estado = { disponible: false, pendiente: null, hoy: r.tirada, proxima: r.proxima };
            pintarBoton();
            mostrarFinal(r.tirada, r.discord);
        }).catch(function () {
            ocupado = false;
            modal.querySelectorAll('.diaria-botones button').forEach(function (b) { b.disabled = false; });
            var b = modal.querySelector('.diaria-cambiar');
            if (b) b.disabled = elegido === null;
            mensaje(modal.querySelector('.diaria-decision').innerHTML + '<p class="diaria-error">Sin conexión. Inténtalo otra vez.</p>');
        });
    }

    function mostrarFinal(t, discord) {
        modal.classList.remove('eligiendo');
        modal.classList.add('terminada');
        casillas().forEach(function (c) {
            var i = +c.dataset.i;
            c.removeAttribute('role'); c.removeAttribute('tabindex'); c.removeAttribute('aria-label'); c.removeAttribute('aria-pressed');
            c.onclick = null; c.onkeydown = null;
            c.classList.toggle('elegida', t.cambiado === i);
            c.querySelector('.diaria-valor').innerHTML = t.cambiado === i
                ? '<s>' + t.stats[i].valor + '</s> ' + t.finales[i] : String(t.finales[i]);
        });
        var aviso = discord === undefined ? '' : discord
            ? '<p class="diaria-ok">Resultado enviado al Discord.</p>'
            : '<p class="diaria-aviso">Tu tirada quedó guardada, pero no se pudo avisar en Discord. Díselo al DM.</p>';
        mensaje('<p class="diaria-resultado">' + t.finales.map(function (v) { return '<b>' + v + '</b>'; }).join('') + '</p>' +
            '<p class="diaria-total">Total ' + t.total + (t.cambiado === null ? ' · sin usar el reroll' : ' · con el reroll') + '</p>' + aviso +
            '<div class="diaria-botones"><button type="button" class="diaria-listo">Listo</button></div>');
        modal.querySelector('.diaria-listo').addEventListener('click', cerrar);
    }

    function mostrarGuardada(t, final) {
        abrirVentana();
        tirada = t; elegido = null;
        casillas().forEach(function (c, i) { fijar(c, t.stats[i]); });
        modal.querySelector('.diaria-reroll-zona').hidden = false;
        fijar(casillaReroll(), t.reroll);
        if (final) mostrarFinal(t); else mostrarDecision();
    }

    function lanzar() {
        if (ocupado) return;
        ocupado = true;
        boton.disabled = true;
        pedir({ accion: 'lanzar' }).then(function (r) {
            if (!r.ok) {
                ocupado = false;
                if (r.disponible !== undefined) estado = r;
                pintarBoton();
                if (estado && estado.pendiente) return mostrarGuardada(estado.pendiente, false);
                abrirVentana();
                mensaje('<p class="diaria-error">' + esc(r.error || 'No se pudo lanzar.') + '</p>');
                return;
            }
            tirada = r.tirada; elegido = null;
            estado = { disponible: false, pendiente: r.tirada, proxima: r.proxima };
            pintarBoton();
            abrirVentana();
            modal.classList.add('lanzando');
            var lista = casillas();
            var paso = Promise.resolve();
            tirada.stats.forEach(function (s, i) {
                paso = paso.then(function () {
                    lista[i].scrollIntoView({ block: 'nearest', behavior: reducido ? 'auto' : 'smooth' });
                    return animar(lista[i], s);
                });
            });
            paso.then(function () {
                var zona = modal.querySelector('.diaria-reroll-zona');
                zona.hidden = false;
                var c = casillaReroll();
                c.scrollIntoView({ block: 'nearest', behavior: reducido ? 'auto' : 'smooth' });
                return espera(250).then(function () { return animar(c, tirada.reroll); });
            }).then(function () {
                modal.classList.remove('lanzando');
                ocupado = false;
                mostrarDecision();
                modal.querySelector('.diaria-decision').scrollIntoView({ block: 'nearest', behavior: reducido ? 'auto' : 'smooth' });
            });
        }).catch(function () {
            ocupado = false;
            pintarBoton();
            abrirVentana();
            mensaje('<p class="diaria-error">Sin conexión. Recarga la página: si el servidor alcanzó a lanzarla, la verás ahí.</p>');
        });
    }

    boton.addEventListener('click', function () {
        if (!estado || !cfg.csrf) return;
        if (estado.pendiente) return mostrarGuardada(estado.pendiente, false);
        if (estado.disponible) lanzar();
    });

    pintarBoton();
    // Para las pruebas automáticas.
    window.favorDiaria = { estado: function () { return estado; }, refrescar: refrescar };
})();
