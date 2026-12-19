/*
 * Tres Alturas · tablero en la página. Las reglas y la IA están en motor.js.
 * La partida se guarda en este navegador (localStorage) para seguirla luego.
 */
(function () {
    'use strict';

    var TA = window.TresAlturas;
    var PIEZAS = JSON.parse(document.getElementById('taPiezas').textContent);
    var CLAVE = 'tres-alturas-partida-v1';
    var TABLAS = 120; // medias jugadas seguidas sin capturas ni avances de Guardia
    var FILAS = 'abcdefg';
    var CLASE_PLANO = ['agujas', 'calles', 'bajo'];

    var $ = function (id) { return document.getElementById(id); };
    var celdas = [];
    var sel = -1;
    var destinos = [];
    var pensando = false;
    var juego = null;

    function esc(t) {
        return String(t).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function nuevaPartida(modo, ladoHumano, nivel) {
        return {
            b: TA.inicial(),
            turno: TA.ALBA,
            quietas: 0,
            caps: [[], []],
            reg: [],
            hist: [],
            ultima: null,
            modo: modo,
            ia: modo === 'ia' ? 1 - ladoHumano : -1,
            nivel: nivel || 2,
            fin: ''
        };
    }

    function guardar() {
        try { localStorage.setItem(CLAVE, JSON.stringify(juego)); } catch (e) { /* modo privado */ }
    }

    function cargar() {
        try {
            var j = JSON.parse(localStorage.getItem(CLAVE) || 'null');
            if (j && Array.isArray(j.b) && j.b.length === TA.TOTAL && Array.isArray(j.hist)) return j;
        } catch (e) { /* partida dañada: se empieza otra */ }
        return null;
    }

    function letra(v) { return TA.TIPOS[TA.tipo(v)].letra; }
    function nombre(v) { return TA.TIPOS[TA.tipo(v)].nombre; }

    function svgPieza(v) {
        var d = (PIEZAS[letra(v)] || {}).icono || '';
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + esc(d) + '"/></svg>';
    }

    /* ---------- Construcción del tablero (una vez) ---------- */

    function construir() {
        var cont = $('taPlanos');
        var html = '';
        for (var p = 0; p < 3; p++) {
            html += '<section class="ta-plano ta-' + CLASE_PLANO[p] + '" id="taPlano' + p + '" aria-label="' + esc(TA.PLANOS[p]) + '">'
                + '<h2 class="ta-plano-nombre"><span>' + esc(TA.PLANOS[p]) + '</span><small>' + ['el cielo', 'la ciudad', 'el subsuelo'][p] + '</small></h2>'
                + '<div class="ta-tablero" role="grid">';
            for (var r = TA.N - 1; r >= 0; r--) {
                for (var c = 0; c < TA.N; c++) {
                    var i = TA.idx(p, r, c);
                    var claro = (r + c) % 2 === 0 ? ' ta-claro' : '';
                    html += '<button type="button" class="ta-casilla' + claro + '" data-i="' + i + '">'
                        + (c === 0 ? '<span class="ta-coord ta-coord-fila">' + (r + 1) + '</span>' : '')
                        + (r === 0 ? '<span class="ta-coord ta-coord-col">' + FILAS.charAt(c) + '</span>' : '')
                        + '<span class="ta-hueco"></span></button>';
                }
            }
            html += '</div></section>';
        }
        cont.innerHTML = html;
        cont.querySelectorAll('.ta-casilla').forEach(function (el) {
            celdas[+el.dataset.i] = el;
        });
        cont.addEventListener('click', function (ev) {
            var el = ev.target.closest('.ta-casilla');
            if (el) pulsar(+el.dataset.i);
        });
    }

    /* ---------- Dibujo ---------- */

    function pintar(animar) {
        var b = juego.b;
        var peligro = {};
        [0, 1].forEach(function (s) {
            if (TA.enPeligro(b, s)) peligro[TA.gobernador(b, s)] = true;
        });
        var objetivo = {};
        destinos.forEach(function (m) { objetivo[m.t] = m; });
        var porPlano = [0, 0, 0];
        destinos.forEach(function (m) { porPlano[TA.plano(m.t)]++; });

        for (var i = 0; i < TA.TOTAL; i++) {
            var el = celdas[i], v = b[i];
            var hueco = el.querySelector('.ta-hueco');
            var clave = v ? String(v) : '';
            if (hueco.dataset.v !== clave) {
                hueco.dataset.v = clave;
                hueco.innerHTML = v
                    ? '<span class="ta-pieza ta-' + (TA.bando(v) ? 'ocaso' : 'alba') + (TA.tipo(v) === TA.T.G ? ' ta-gob' : '') + '">' + svgPieza(v) + '</span>'
                    : '';
            }
            var m = objetivo[i];
            el.classList.toggle('ta-sel', i === sel);
            el.classList.toggle('ta-destino', !!m && !v);
            el.classList.toggle('ta-captura', !!m && !!v && m.k === 0);
            el.classList.toggle('ta-tiro', !!m && m.k === 1);
            el.classList.toggle('ta-ultima', !!juego.ultima && (juego.ultima.f === i || juego.ultima.t === i));
            el.classList.toggle('ta-peligro', !!peligro[i]);
            var desc = TA.casillaTexto(i).replace('·', ' ') + (v ? ', ' + nombre(v) + ' del ' + TA.BANDOS[TA.bando(v)] : ', vacía');
            if (m) desc += m.k === 1 ? ', disparar' : v ? ', capturar' : ', mover aquí';
            el.setAttribute('aria-label', desc);
        }
        if (animar && juego.ultima) {
            var el2 = celdas[juego.ultima.k === 1 ? juego.ultima.t : juego.ultima.t];
            el2.classList.remove('ta-anim', 'ta-anim-tiro');
            void el2.offsetWidth;
            el2.classList.add(juego.ultima.k === 1 ? 'ta-anim-tiro' : 'ta-anim');
        }

        document.querySelectorAll('#taSaltos a').forEach(function (a) {
            var n = porPlano[+a.dataset.plano];
            a.querySelector('b').textContent = n ? String(n) : '';
            a.classList.toggle('ta-con-destinos', n > 0);
        });

        pintarEstado(peligro);
        pintarFicha();
        pintarCapturas();
        pintarRegistro();
        $('taDeshacer').disabled = !juego.hist.length || pensando;
    }

    function pintarEstado(peligro) {
        var turno = $('taTurno'), aviso = $('taAviso');
        document.body.dataset.turno = juego.turno ? 'ocaso' : 'alba';
        if (juego.fin) {
            turno.textContent = juego.fin;
            aviso.textContent = 'Pulsa «Nueva partida» para jugar otra.';
            return;
        }
        var quien = 'Turno del ' + TA.BANDOS[juego.turno];
        if (juego.modo === 'ia') quien += juego.turno === juego.ia ? ' (IA)' : ' (tú)';
        turno.textContent = pensando ? 'La IA está pensando…' : quien;
        var g = TA.gobernador(juego.b, juego.turno);
        aviso.textContent = peligro[g] ? '¡Tu Gobernador está amenazado!' : '';
    }

    function pintarFicha() {
        var caja = $('taFicha');
        if (sel < 0) {
            caja.innerHTML = '<h2>Pieza</h2><p class="ta-ficha-vacia">Toca una pieza para ver adónde puede ir.</p>';
            return;
        }
        var v = juego.b[sel], info = PIEZAS[letra(v)] || {};
        var n = destinos.length;
        caja.innerHTML = '<h2><span class="ta-ficha-icono ta-' + (TA.bando(v) ? 'ocaso' : 'alba') + '">' + svgPieza(v) + '</span> '
            + esc(info.nombre || nombre(v)) + '</h2>'
            + '<p class="ta-ficha-donde">' + esc(TA.BANDOS[TA.bando(v)]) + ' · ' + esc(TA.casillaTexto(sel)) + ' · '
            + (n ? n + (n === 1 ? ' jugada posible' : ' jugadas posibles') : 'sin jugadas ahora') + '</p>'
            + '<p>' + esc(info.regla || '') + '</p>';
    }

    function pintarCapturas() {
        [0, 1].forEach(function (s) {
            $('taCap' + s).innerHTML = juego.caps[s].map(function (v) {
                return '<span class="ta-mini ta-' + (TA.bando(v) ? 'ocaso' : 'alba') + '" title="' + esc(nombre(v)) + '">' + svgPieza(v) + '</span>';
            }).join('') || '<span class="ta-nada">—</span>';
        });
    }

    function pintarRegistro() {
        var ol = $('taRegistro');
        ol.innerHTML = juego.reg.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
        ol.scrollTop = ol.scrollHeight;
    }

    /* ---------- Jugar ---------- */

    function turnoHumano() {
        return !juego.fin && !pensando && juego.turno !== juego.ia;
    }

    function pulsar(i) {
        if (!turnoHumano()) return;
        var v = juego.b[i];
        var m = destinos.filter(function (x) { return x.t === i; })[0];
        if (m) { jugar(m); return; }
        if (v && TA.bando(v) === juego.turno && i !== sel) {
            sel = i;
            destinos = TA.jugadas(juego.b, juego.turno).filter(function (x) { return x.f === i; });
        } else {
            sel = -1;
            destinos = [];
        }
        pintar(false);
    }

    function textoJugada(b, m) {
        var v = b[m.f], cap = b[m.t];
        var t = TA.BANDOS[TA.bando(v)] + ': ' + nombre(v) + ' ' + TA.casillaTexto(m.f);
        if (m.k === 1) return t + ' dispara a ' + nombre(cap) + ' en ' + TA.casillaTexto(m.t);
        t += ' → ' + TA.casillaTexto(m.t);
        if (cap) t += ' × ' + nombre(cap);
        if (TA.asciende(b, m)) t += ' (asciende a Capitán)';
        return t;
    }

    function jugar(m) {
        var b = juego.b, mover = b[m.f], cap = b[m.t];
        juego.hist.push({ b: b, turno: juego.turno, quietas: juego.quietas, caps: [juego.caps[0].slice(), juego.caps[1].slice()], reg: juego.reg.length, ultima: juego.ultima, fin: juego.fin });
        juego.reg.push(textoJugada(b, m));
        if (cap) juego.caps[juego.turno].push(cap);
        juego.quietas = cap || TA.tipo(mover) === TA.T.P ? 0 : juego.quietas + 1;
        juego.b = TA.aplicar(b, m);
        juego.ultima = { f: m.f, t: m.t, k: m.k };
        sel = -1;
        destinos = [];

        var ganador = juego.turno;
        juego.turno = 1 - juego.turno;
        if (cap && TA.tipo(cap) === TA.T.G) {
            juego.fin = '¡Gana el ' + TA.BANDOS[ganador] + '! El Gobernador del ' + TA.BANDOS[1 - ganador] + ' ha caído.';
        } else if (!TA.jugadas(juego.b, juego.turno).length) {
            juego.fin = '¡Gana el ' + TA.BANDOS[ganador] + '! El ' + TA.BANDOS[juego.turno] + ' no puede mover.';
        } else if (juego.quietas >= TABLAS) {
            juego.fin = 'Tablas: 60 turnos sin capturas ni avances de Guardia.';
        }
        if (juego.fin) juego.reg.push(juego.fin);
        guardar();
        pintar(true);
        siguiente();
    }

    function siguiente() {
        if (juego.fin || juego.turno !== juego.ia) return;
        pensando = true;
        pintar(false);
        // Deja que la página se pinte antes de pensar.
        setTimeout(function () {
            var m = TA.elegir(juego.b, juego.turno, juego.nivel);
            pensando = false;
            if (m) jugar(m); else pintar(false);
        }, 450);
    }

    function deshacer() {
        if (!juego.hist.length || pensando) return;
        // Contra la IA se deshace también su respuesta, para volver a tu turno.
        do {
            var h = juego.hist.pop();
            juego.b = h.b;
            juego.turno = h.turno;
            juego.quietas = h.quietas;
            juego.caps = h.caps;
            juego.reg.length = h.reg;
            juego.ultima = h.ultima;
            juego.fin = h.fin;
        } while (juego.hist.length && juego.turno === juego.ia);
        sel = -1;
        destinos = [];
        guardar();
        pintar(false);
        siguiente();
    }

    /* ---------- Nueva partida ---------- */

    function abrirDialogo() {
        var d = $('taDialogo');
        var f = $('taFormNueva');
        var modo = function () { return f.elements.modo.value; };
        var sync = function () {
            f.querySelectorAll('.ta-solo-ia').forEach(function (fs) { fs.disabled = modo() !== 'ia'; });
        };
        f.onchange = sync;
        sync();
        if (typeof d.showModal === 'function') d.showModal();
        else if (window.confirm('¿Empezar una partida nueva para dos jugadores?')) empezar('local', 0, 2);
    }

    function empezar(modo, lado, nivel) {
        juego = nuevaPartida(modo, lado, nivel);
        sel = -1;
        destinos = [];
        pensando = false;
        guardar();
        pintar(false);
        siguiente();
    }

    function iniciar() {
        construir();
        juego = cargar() || nuevaPartida('local', 0, 2);
        pintar(false);
        siguiente();

        $('taNueva').addEventListener('click', abrirDialogo);
        $('taDeshacer').addEventListener('click', deshacer);
        $('taCancelar').addEventListener('click', function () { $('taDialogo').close(); });
        $('taFormNueva').addEventListener('submit', function () {
            var f = this.elements;
            empezar(f.modo.value, +f.lado.value, +f.nivel.value);
        });
        document.addEventListener('keydown', function (ev) {
            if (ev.key === 'Escape' && sel >= 0) { sel = -1; destinos = []; pintar(false); }
        });
        document.querySelectorAll('#taSaltos a').forEach(function (a) {
            a.addEventListener('click', function (ev) {
                ev.preventDefault();
                var p = $('taPlano' + a.dataset.plano);
                p.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        });
    }

    iniciar();
})();
