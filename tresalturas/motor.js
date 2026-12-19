/*
 * Tres Alturas · motor del juego (reglas + IA). No toca la página.
 *
 * Tres tableros de 7×7 apilados: 0 = Las Agujas (cielo), 1 = Las Calles,
 * 2 = Bajomontaña. Casilla = plano*49 + fila*7 + columna (fila 0 = fila 1 del
 * Alba). Pieza = tipo + 16 si es del Ocaso; 0 = vacía.
 * Gana quien captura al Gobernador rival. Las reglas completas están en reglas.php.
 */
(function (root) {
    'use strict';

    var N = 7, PL = 49, TOTAL = 147;
    var G = 1, C = 2, A = 3, B = 4, P = 5, H = 6, AE = 7, M = 8, K = 9;
    var ALBA = 0, OCASO = 1;

    var TIPOS = {};
    TIPOS[G] = { letra: 'G', nombre: 'Gobernador', valor: 0 };
    TIPOS[C] = { letra: 'C', nombre: 'Capitán', valor: 7 };
    TIPOS[A] = { letra: 'R', nombre: 'Arcanista', valor: 4.5 };
    TIPOS[B] = { letra: 'B', nombre: 'Ballestero', valor: 4 };
    TIPOS[P] = { letra: 'U', nombre: 'Guardia', valor: 1 };
    TIPOS[H] = { letra: 'H', nombre: 'Halcón', valor: 3.5 };
    TIPOS[AE] = { letra: 'E', nombre: 'Aeronave', valor: 5 };
    TIPOS[M] = { letra: 'M', nombre: 'Minero', valor: 1.6 };
    TIPOS[K] = { letra: 'K', nombre: 'Acechador', valor: 3.5 };

    var PLANOS = ['Las Agujas', 'Las Calles', 'Bajomontaña'];
    var PLANO_CORTO = ['A', 'C', 'B'];
    var BANDOS = ['Alba', 'Ocaso'];

    var D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    var D4 = D8.slice(0, 4);
    var DIAG = D8.slice(4);

    function idx(p, r, c) { return p * PL + r * N + c; }
    function plano(i) { return (i / PL) | 0; }
    function fila(i) { return ((i % PL) / N) | 0; }
    function col(i) { return i % N; }
    function dentro(r, c) { return r >= 0 && r < N && c >= 0 && c < N; }
    function tipo(v) { return v & 15; }
    function bando(v) { return v >> 4; }
    function pieza(t, s) { return t + (s ? 16 : 0); }

    /* Posición inicial. Cada fila se escribe de la columna a a la g. */
    function inicial() {
        var b = new Array(TOTAL).fill(0);
        var filas = [
            // [plano, fila desde el propio borde, piezas]
            [0, 0, [AE, 0, H, 0, H, 0, AE]],
            [0, 1, [0, 0, 0, H, 0, 0, 0]],
            [1, 0, [B, A, C, G, C, A, B]],
            [1, 1, [P, P, P, P, P, P, P]],
            [2, 0, [K, M, 0, 0, 0, M, K]],
            [2, 1, [0, 0, M, 0, M, 0, 0]]
        ];
        filas.forEach(function (f) {
            for (var c = 0; c < N; c++) {
                if (!f[2][c]) continue;
                b[idx(f[0], f[1], c)] = pieza(f[2][c], ALBA);
                b[idx(f[0], N - 1 - f[1], c)] = pieza(f[2][c], OCASO);
            }
        });
        return b;
    }

    /*
     * Jugadas posibles del bando s. Cada jugada es {f: origen, t: destino, k}:
     * k = 0 se mueve (y captura si hay rival), k = 1 disparo del Ballestero
     * (captura sin moverse).
     */
    function jugadas(b, s) {
        var out = [];
        for (var i = 0; i < TOTAL; i++) {
            var v = b[i];
            if (v && bando(v) === s) piezaJugadas(b, i, out);
        }
        return out;
    }

    function piezaJugadas(b, i, out) {
        var v = b[i], s = bando(v), t = tipo(v);
        var p = plano(i), r = fila(i), c = col(i);

        function libre(j) { return b[j] === 0; }
        function rival(j) { return b[j] !== 0 && bando(b[j]) !== s; }
        function add(j, k) { out.push({ f: i, t: j, k: k || 0 }); }
        function paso(j) { if (libre(j) || rival(j)) add(j); }
        function deslizar(dirs, max) {
            dirs.forEach(function (d) {
                for (var n = 1; n <= max; n++) {
                    var rr = r + d[0] * n, cc = c + d[1] * n;
                    if (!dentro(rr, cc)) break;
                    var j = idx(p, rr, cc);
                    if (libre(j)) { add(j); continue; }
                    if (rival(j)) add(j);
                    break;
                }
            });
        }
        function vecinos(dirs, fn) {
            dirs.forEach(function (d) {
                var rr = r + d[0], cc = c + d[1];
                if (dentro(rr, cc)) fn(idx(p, rr, cc), rr, cc);
            });
        }

        switch (t) {
            case G:
                vecinos(D8, paso);
                if (p > 0) paso(idx(p - 1, r, c));
                if (p < 2) paso(idx(p + 1, r, c));
                break;
            case C:
                deslizar(D8, 3);
                break;
            case A:
                deslizar(DIAG, N);
                for (var q = 0; q < 3; q++) if (q !== p && libre(idx(q, r, c))) add(idx(q, r, c));
                break;
            case B:
                vecinos(D8, function (j) { if (libre(j)) add(j); });
                D8.forEach(function (d) {
                    var r1 = r + d[0], c1 = c + d[1], r2 = r + 2 * d[0], c2 = c + 2 * d[1];
                    if (dentro(r2, c2) && libre(idx(p, r1, c1)) && rival(idx(p, r2, c2))) add(idx(p, r2, c2), 1);
                });
                if (p > 0 && rival(idx(p - 1, r, c))) add(idx(p - 1, r, c), 1);
                if (p < 2 && rival(idx(p + 1, r, c))) add(idx(p + 1, r, c), 1);
                break;
            case P:
                var dr = s === ALBA ? 1 : -1;
                if (dentro(r + dr, c) && libre(idx(p, r + dr, c))) add(idx(p, r + dr, c));
                [-1, 1].forEach(function (dc) {
                    if (dentro(r + dr, c + dc) && rival(idx(p, r + dr, c + dc))) add(idx(p, r + dr, c + dc));
                });
                break;
            case H:
                if (p === 0) {
                    deslizar(D8, 2);
                    // Picado: captura en Las Calles, justo debajo o en cruz alrededor.
                    [[0, 0]].concat(D4).forEach(function (d) {
                        var rr = r + d[0], cc = c + d[1];
                        if (dentro(rr, cc) && rival(idx(1, rr, cc))) add(idx(1, rr, cc));
                    });
                } else {
                    vecinos(D8, paso);
                    if (p === 1 && libre(idx(0, r, c))) add(idx(0, r, c));
                }
                break;
            case AE:
                if (p === 0) {
                    deslizar(D4, 3);
                    if (libre(idx(1, r, c))) add(idx(1, r, c));
                } else {
                    deslizar(D4, 2);
                    if (libre(idx(p - 1, r, c))) add(idx(p - 1, r, c));
                }
                break;
            case M:
                vecinos(D4, function (j) { if (libre(j)) add(j); });
                vecinos(DIAG, function (j) { if (rival(j)) add(j); });
                if (p === 2) paso(idx(1, r, c));
                else if (p === 1) paso(idx(2, r, c));
                break;
            case K:
                D8.forEach(function (d) {
                    var rr = r + 2 * d[0], cc = c + 2 * d[1];
                    if (dentro(rr, cc)) paso(idx(p, rr, cc));
                });
                if (p === 2) {
                    // Emboscada: sale a Las Calles junto a la casilla de arriba.
                    D4.forEach(function (d) {
                        var rr = r + d[0], cc = c + d[1];
                        if (dentro(rr, cc)) paso(idx(1, rr, cc));
                    });
                } else if (p === 1 && libre(idx(2, r, c))) {
                    add(idx(2, r, c));
                }
                break;
        }
    }

    /* ¿La jugada asciende a una Guardia? (llega a la última fila de Las Calles) */
    function asciende(b, m) {
        if (m.k === 1) return false;
        var v = b[m.f];
        if (tipo(v) !== P) return false;
        var meta = bando(v) === ALBA ? N - 1 : 0;
        return fila(m.t) === meta;
    }

    function aplicar(b, m) {
        var nb = b.slice();
        if (m.k === 1) { nb[m.t] = 0; return nb; }
        var v = nb[m.f];
        if (asciende(b, m)) v = pieza(C, bando(v));
        nb[m.t] = v;
        nb[m.f] = 0;
        return nb;
    }

    function gobernador(b, s) {
        var g = pieza(G, s);
        for (var i = 0; i < TOTAL; i++) if (b[i] === g) return i;
        return -1;
    }

    /* Casillas del bando s que el rival podría capturar ahora mismo. */
    function amenazadas(b, s) {
        var set = {};
        jugadas(b, 1 - s).forEach(function (m) { if (b[m.t] && bando(b[m.t]) === s) set[m.t] = true; });
        return set;
    }

    function enPeligro(b, s) {
        var g = gobernador(b, s);
        return g >= 0 && !!amenazadas(b, s)[g];
    }

    /* ---------- IA ---------- */

    var GANA = 100000;

    function evaluar(b, s) {
        var total = 0;
        for (var i = 0; i < TOTAL; i++) {
            var v = b[i];
            if (!v) continue;
            var t = tipo(v), duenio = bando(v);
            var val = TIPOS[t].valor;
            var r = fila(i), c = col(i);
            if (t === P) val += 0.12 * (duenio === ALBA ? r : N - 1 - r);
            // Un poco de preferencia por el centro.
            val += 0.04 * (3 - Math.abs(3 - c)) + 0.03 * (3 - Math.abs(3 - r));
            total += duenio === s ? val : -val;
        }
        return total;
    }

    function ordenar(b, lista) {
        return lista.map(function (m) {
            var v = b[m.t];
            return { m: m, o: v ? TIPOS[tipo(v)].valor * 10 + (tipo(v) === G ? 1000 : 0) - TIPOS[tipo(b[m.f])].valor : 0 };
        }).sort(function (x, y) { return y.o - x.o; }).map(function (x) { return x.m; });
    }

    function negamax(b, s, prof, alfa, beta, ctx) {
        ctx.nodos++;
        if (prof === 0) return evaluar(b, s);
        var lista = jugadas(b, s);
        if (!lista.length) return -GANA + 50;
        for (var n = 0; n < lista.length; n++) {
            if (b[lista[n].t] === pieza(G, 1 - s)) return GANA + prof;
        }
        lista = ordenar(b, lista);
        var mejor = -Infinity;
        for (var j = 0; j < lista.length; j++) {
            var val = -negamax(aplicar(b, lista[j]), 1 - s, prof - 1, -beta, -alfa, ctx);
            if (val > mejor) mejor = val;
            if (val > alfa) alfa = val;
            if (alfa >= beta) break;
        }
        return mejor;
    }

    /*
     * Elige la jugada de la IA. nivel: 1 Aprendiz, 2 Veterano, 3 Maestro.
     * rnd: función aleatoria (para pruebas).
     */
    function elegir(b, s, nivel, rnd) {
        rnd = rnd || Math.random;
        var prof = nivel >= 3 ? 3 : nivel === 2 ? 2 : 1;
        var ruido = nivel >= 3 ? 0.15 : nivel === 2 ? 0.4 : 1.6;
        var lista = jugadas(b, s);
        if (!lista.length) return null;
        for (var n = 0; n < lista.length; n++) if (b[lista[n].t] === pieza(G, 1 - s)) return lista[n];
        lista = ordenar(b, lista);
        var ctx = { nodos: 0 };
        var mejor = null, mejorVal = -Infinity;
        lista.forEach(function (m) {
            var val = -negamax(aplicar(b, m), 1 - s, prof - 1, -Infinity, Infinity, ctx) + rnd() * ruido;
            if (val > mejorVal) { mejorVal = val; mejor = m; }
        });
        return mejor;
    }

    function casillaTexto(i) {
        return PLANO_CORTO[plano(i)] + '·' + 'abcdefg'.charAt(col(i)) + (fila(i) + 1);
    }

    root.TresAlturas = {
        N: N, PL: PL, TOTAL: TOTAL, ALBA: ALBA, OCASO: OCASO,
        T: { G: G, C: C, A: A, B: B, P: P, H: H, AE: AE, M: M, K: K },
        TIPOS: TIPOS, PLANOS: PLANOS, PLANO_CORTO: PLANO_CORTO, BANDOS: BANDOS,
        idx: idx, plano: plano, fila: fila, col: col, tipo: tipo, bando: bando, pieza: pieza,
        inicial: inicial, jugadas: jugadas, aplicar: aplicar, asciende: asciende,
        gobernador: gobernador, amenazadas: amenazadas, enPeligro: enPeligro,
        evaluar: evaluar, elegir: elegir, casillaTexto: casillaTexto
    };
})(typeof window !== 'undefined' ? window : globalThis);
