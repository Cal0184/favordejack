/*
 * Pruebas de las reglas de Tres Alturas (tresalturas/motor.js).
 * Uso: node herramientas/pruebas/tresalturas.js
 */
'use strict';
require('../../tresalturas/motor.js');
const T = globalThis.TresAlturas;
const { G, C, A, B, P, H, AE, M, K } = T.T;
let fallos = 0;
function ok(cond, texto) { console.log((cond ? 'OK   ' : 'FALLA') + ' ' + texto); if (!cond) fallos++; }
function vacio() { return new Array(T.TOTAL).fill(0); }
function destinos(b, i) { return T.jugadas(b, T.bando(b[i])).filter(m => m.f === i); }
function tiene(b, i, j, k = 0) { return destinos(b, i).some(m => m.t === j && m.k === k); }
const X = (p, casilla) => T.idx(p, +casilla[1] - 1, 'abcdefg'.indexOf(casilla[0]));

// Posición inicial
const ini = T.inicial();
const cuenta = s => ini.filter(v => v && T.bando(v) === s).length;
ok(cuenta(0) === 25 && cuenta(1) === 25, '25 piezas por bando');
ok(ini[X(1, 'd1')] === T.pieza(G, 0) && ini[X(1, 'd7')] === T.pieza(G, 1), 'Gobernadores en C·d1 y C·d7');
ok(T.jugadas(ini, 0).length === T.jugadas(ini, 1).length, 'la posición inicial es simétrica');

// Ballestero: dispara a 2 casillas y en vertical, sin moverse
let b = vacio();
b[X(1, 'd4')] = T.pieza(B, 0);
b[X(1, 'd6')] = T.pieza(P, 1);
b[X(0, 'd4')] = T.pieza(H, 1);
b[X(1, 'f6')] = T.pieza(P, 1);
ok(tiene(b, X(1, 'd4'), X(1, 'd6'), 1), 'Ballestero dispara a 2 casillas en línea');
ok(tiene(b, X(1, 'd4'), X(1, 'f6'), 1), 'Ballestero dispara a 2 casillas en diagonal');
ok(tiene(b, X(1, 'd4'), X(0, 'd4'), 1), 'Ballestero dispara hacia arriba');
let nb = T.aplicar(b, { f: X(1, 'd4'), t: X(1, 'd6'), k: 1 });
ok(nb[X(1, 'd4')] === T.pieza(B, 0) && nb[X(1, 'd6')] === 0, 'el disparo no mueve al Ballestero');
b[X(1, 'd5')] = T.pieza(P, 0);
ok(!tiene(b, X(1, 'd4'), X(1, 'd6'), 1), 'no dispara si la casilla del medio está ocupada');

// Halcón: picado sobre Las Calles
b = vacio();
b[X(0, 'c3')] = T.pieza(H, 0);
b[X(1, 'c4')] = T.pieza(P, 1);
b[X(1, 'd4')] = T.pieza(P, 1);
ok(tiene(b, X(0, 'c3'), X(1, 'c4')), 'Halcón cae en cruz junto a la casilla de abajo');
ok(!tiene(b, X(0, 'c3'), X(1, 'd4')), 'Halcón no cae en diagonal');

// Guardia asciende a Capitán
b = vacio();
b[X(1, 'b6')] = T.pieza(P, 0);
nb = T.aplicar(b, { f: X(1, 'b6'), t: X(1, 'b7'), k: 0 });
ok(nb[X(1, 'b7')] === T.pieza(C, 0), 'Guardia asciende en la última fila');

// Arcanista: paso arcano a cualquier plano, sin capturar
b = vacio();
b[X(1, 'e2')] = T.pieza(A, 0);
b[X(2, 'e2')] = T.pieza(M, 1);
ok(tiene(b, X(1, 'e2'), X(0, 'e2')), 'Arcanista sube a Las Agujas');
ok(!tiene(b, X(1, 'e2'), X(2, 'e2')), 'Arcanista no captura con el paso arcano');

// Acechador: emboscada desde Bajomontaña
b = vacio();
b[X(2, 'd4')] = T.pieza(K, 1);
ok(tiene(b, X(2, 'd4'), X(1, 'd5')) && !tiene(b, X(2, 'd4'), X(1, 'd4')), 'Acechador sale junto a la casilla de arriba, no encima');

// Aeronave: 3 casillas en el cielo, baja solo a casilla vacía
b = vacio();
b[X(0, 'a1')] = T.pieza(AE, 0);
ok(tiene(b, X(0, 'a1'), X(0, 'a4')) && !tiene(b, X(0, 'a1'), X(0, 'a5')), 'Aeronave vuela hasta 3 casillas');
ok(tiene(b, X(0, 'a1'), X(1, 'a1')), 'Aeronave desembarca en Las Calles');

// Peligro del Gobernador
b = vacio();
b[X(1, 'd1')] = T.pieza(G, 0);
b[X(1, 'd3')] = T.pieza(B, 1);
ok(T.enPeligro(b, 0), 'avisa que el Gobernador está amenazado');

// La IA captura al Gobernador si puede
ok((T.elegir(b, 1, 1) || {}).t === X(1, 'd1'), 'la IA no deja escapar al Gobernador');

console.log(fallos ? fallos + ' prueba(s) fallaron' : 'Todo bien');
process.exit(fallos ? 1 : 0);
