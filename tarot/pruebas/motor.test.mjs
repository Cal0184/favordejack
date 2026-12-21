// Pruebas del motor y del contenido: node --test tarot/pruebas/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fuenteAzar, semilla, barajar } from '../js/azar.js';
import * as M from '../js/motor.js';
import { interpretar, textoPlano } from '../js/interpretacion.js';
import { responder, PREGUNTAS } from '../js/oraculo.js';

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const leer = (p) => JSON.parse(readFileSync(path.join(raiz, p), 'utf8'));
const mazo = leer('mazo/mazo.json');
const textos = leer('datos/interpretaciones.json').cartas;
const tiradas = leer('datos/tiradas.json');
const cartas = new Map(mazo.cartas.map((c) => [c.id, c]));
const ids = mazo.cartas.map((c) => c.id);
const mayores = mazo.cartas.filter((c) => c.arcano === 'mayor').map((c) => c.id);

test('catálogo: 78 cartas únicas, 22 mayores, 14 por palo, archivos presentes', () => {
  assert.equal(ids.length, 78);
  assert.equal(new Set(ids).size, 78);
  assert.equal(mayores.length, 22);
  for (const p of ['Copas', 'Oros', 'Espadas', 'Bastos']) assert.equal(mazo.cartas.filter((c) => c.palo === p).length, 14, p);
  for (const c of [...mazo.cartas, ...mazo.alternativas]) {
    assert.ok(existsSync(path.join(raiz, 'mazo', c.imagen)), c.imagen);
    assert.ok(existsSync(path.join(raiz, 'mazo', c.miniatura)), c.miniatura);
  }
  assert.ok(existsSync(path.join(raiz, 'mazo', mazo.reverso)));
});

test('alternativas: 5 de Bastos, cada una apunta a una carta existente y nunca entra al sorteo', () => {
  assert.equal(mazo.alternativas.length, 5);
  for (const a of mazo.alternativas) {
    assert.ok(cartas.has(a.variante_de));
    assert.ok(!ids.includes(a.id));
    assert.equal(cartas.get(a.variante_de).palo, 'Bastos');
  }
});

test('Tamara = Seis de Espadas, Iván Greco = Rey de Bastos', () => {
  assert.equal(cartas.get('espadas-06-seis-de-espadas').personaje, 'Tamara');
  assert.equal(cartas.get('bastos-14-rey-de-bastos').personaje, 'Iván Greco');
});

test('156 interpretaciones completas y distintas', () => {
  const campos = ['claves', 'tono', 'breve', 'significado', 'tension', 'consejo', 'recurso', 'desenlace', 'pregunta', 'personaje', 'sino', 'sino_motivo'];
  const vistos = new Set();
  for (const id of ids) {
    const t = textos[id];
    assert.ok(t, id);
    assert.ok(t.escena && t.tema, id);
    for (const o of ['derecho', 'invertido']) {
      for (const f of campos) assert.ok(t[o][f] && t[o][f].length, `${id} ${o} ${f}`);
      assert.ok(['si', 'no', 'matiz'].includes(t[o].sino));
      assert.equal(t[o].claves[0], cartas.get(id)[o], `${id}: la primera clave debe ser la del dueño`);
      for (const f of ['significado', 'tension', 'consejo', 'recurso', 'desenlace']) {
        assert.ok(!vistos.has(t[o][f]), `texto repetido en ${id} ${o} ${f}`);
        vistos.add(t[o][f]);
      }
    }
  }
  assert.equal(Object.keys(textos).length, 78);
});

test('Fisher-Yates: 78 sin repeticiones y mayores solo usa 22', () => {
  for (let s = 1; s <= 50; s++) {
    fuenteAzar(semilla(s));
    const l = M.nuevaLectura({ tirada: 'libre', posiciones: ids.map((_, i) => ({ id: 'p' + i, nombre: 'P' + i, rol: 'presente' })), idsMazo: ids });
    M.barajarLectura(l);
    while (!M.completa(l)) M.elegir(l, (s * 7) % l.restante.length);
    assert.equal(new Set(l.elegidas.map((c) => c.id)).size, 78);
    assert.equal(l.restante.length, 0);
    const m = M.nuevaLectura({ tirada: 'cinco', posiciones: [1, 2, 3, 4, 5].map((i) => ({ id: 'p' + i, rol: 'presente' })), idsMazo: mayores });
    M.barajarLectura(m);
    for (let i = 0; i < 5; i++) M.elegir(m, 0);
    for (const c of m.elegidas) assert.ok(mayores.includes(c.id));
  }
});

test('uniformidad aproximada de la primera carta (azar real)', () => {
  fuenteAzar((n) => { const b = new Uint32Array(1); const lim = 2 ** 32 - (2 ** 32 % n); for (;;) { crypto.getRandomValues(b); if (b[0] < lim) return b[0] % n; } });
  const cuenta = new Array(22).fill(0);
  const N = 22000;
  for (let i = 0; i < N; i++) cuenta[mayores.indexOf(barajar(mayores)[0])]++;
  for (const c of cuenta) assert.ok(Math.abs(c - N / 22) < 200, `frecuencia desviada: ${c}`);
});

test('invertidas: 50 % independiente cuando están activas y 0 % si no', () => {
  let inv = 0; let total = 0;
  for (let i = 0; i < 300; i++) {
    const l = M.barajarLectura(M.nuevaLectura({ tirada: 'x', posiciones: [{ rol: 'presente' }], idsMazo: ids }));
    for (const id of ids) { total++; if (l.orientacion[id]) inv++; }
  }
  assert.ok(Math.abs(inv / total - 0.5) < 0.02, `proporción ${inv / total}`);
  const l = M.barajarLectura(M.nuevaLectura({ tirada: 'x', posiciones: [{ rol: 'presente' }], idsMazo: ids, invertidas: false }));
  assert.ok(Object.values(l.orientacion).every((v) => v === false));
});

test('elegir toma la carta exacta del lugar tocado; deshacer la devuelve a su sitio', () => {
  const l = M.barajarLectura(M.nuevaLectura({ tirada: 'tres', posiciones: [{}, {}, {}].map((p, i) => ({ id: 'p' + i, rol: 'presente' })), idsMazo: ids }));
  const antes = l.restante.slice();
  const esperada = l.restante[40];
  const c = M.elegir(l, 40);
  assert.equal(c.id, esperada);
  assert.equal(c.invertida, l.orientacion[esperada]);
  M.deshacer(l);
  assert.deepEqual(l.restante, antes);
  M.elegir(l, 3); M.revelar(l, 0);
  assert.equal(M.puedeDeshacer(l), false);
  assert.throws(() => M.deshacer(l));
});

test('cortar rota el mazo sin perder cartas', () => {
  const l = M.barajarLectura(M.nuevaLectura({ tirada: 'x', posiciones: [{ rol: 'presente' }], idsMazo: ids }));
  const a = l.restante.slice();
  M.cortar(l, 30);
  assert.deepEqual(l.restante, a.slice(30).concat(a.slice(0, 30)));
});

test('serializar/restaurar conserva cartas, orden y orientación', () => {
  const l = M.barajarLectura(M.nuevaLectura({ tirada: 'tres', posiciones: [{ rol: 'pasado' }, { rol: 'presente' }, { rol: 'desenlace' }], idsMazo: ids, pregunta: 'x' }));
  M.elegir(l, 5); M.elegir(l, 9); M.revelar(l, 0);
  const r = M.restaurar(M.serializar(l));
  assert.deepEqual(r, l);
  r.restante.push(r.elegidas[0].id);
  assert.throws(() => M.restaurar(JSON.stringify(r)), /repetidas/);
});

test('aclaratoria sale del mazo restante', () => {
  const l = M.barajarLectura(M.nuevaLectura({ tirada: 'u', posiciones: [{ rol: 'presente' }], idsMazo: ids }));
  M.elegir(l, 0);
  const top = l.restante[0];
  const a = M.aclaratoria(l, 0);
  assert.equal(a.id, top);
  assert.ok(!l.restante.includes(top));
});

test('todas las tiradas se interpretan de principio a fin (y la interpretación no cambia el resultado)', () => {
  fuenteAzar(semilla(99));
  for (const t of tiradas.tiradas) {
    const posiciones = t.posiciones.length ? t.posiciones : [1, 2, 3].map((i) => ({ id: 'c' + i, nombre: 'Carta ' + i, rol: 'presente' }));
    const l = M.barajarLectura(M.nuevaLectura({ tirada: t.id, posiciones, idsMazo: ids }));
    while (!M.completa(l)) M.elegir(l, Math.floor(l.restante.length / 2));
    M.revelarTodas(l);
    if (t.balanza) l.fiel = 1;
    const copia = JSON.stringify(l);
    const res = interpretar(l, cartas, textos, t);
    assert.equal(JSON.stringify(l), copia, 'interpretar no debe modificar la lectura');
    assert.equal(res.cartas.length, posiciones.length, t.id);
    if (!t.sinInterpretacion) {
      assert.ok(res.sintesis.conclusion.texto.length > 20, t.id);
      assert.ok(textoPlano(res).length > 50);
      for (const p of PREGUNTAS) assert.ok(responder(p.id, res, cartas, { a: 0, b: Math.min(1, res.cartas.length - 1) }).texto.length > 5);
    }
    if (t.sino) assert.ok(['si', 'no', 'matiz'].includes(res.sino.valor), t.id);
  }
});

test('prueba editorial: Tamara como obstáculo ≠ como consejo; Iván invertido ≠ al derecho como aliado', () => {
  const tirada = tiradas.tiradas.find((t) => t.id === 'cinco');
  const lee = (orden) => {
    const l = M.lecturaManual({ tirada: 'cinco', posiciones: tirada.posiciones, cartas: orden });
    return interpretar(l, cartas, textos, tirada);
  };
  const T = 'espadas-06-seis-de-espadas'; const I = 'bastos-14-rey-de-bastos';
  const otros = ['mayores-17-la-estrella', 'copas-02-dos-de-copas', 'oros-08-ocho-de-oros'].map((id) => ({ id, invertida: false }));
  const comoObstaculo = lee([otros[0], { id: T, invertida: false }, { id: I, invertida: true }, otros[1], otros[2]]);
  const comoConsejo = lee([otros[0], otros[1], { id: I, invertida: false }, { id: T, invertida: false }, otros[2]]);
  const tObs = comoObstaculo.cartas[1].texto; const tCon = comoConsejo.cartas[3].texto;
  assert.notEqual(tObs, tCon);
  assert.ok(tObs.includes(textos[T].derecho.tension));
  assert.ok(tCon.includes(textos[T].derecho.consejo));
  const ivInv = comoObstaculo.cartas[2].texto; const ivDer = comoConsejo.cartas[2].texto;
  assert.ok(ivInv.includes(textos[I].invertido.recurso));
  assert.ok(ivDer.includes(textos[I].derecho.recurso));
  assert.notEqual(ivInv, ivDer);
});

test('ninguna tirada coloca una carta encima de otra (salvo la que cruza)', () => {
  // Misma geometría que Mesa.reajustar: ancho 1, alto 1,5; x en pasos de 1,2 y y en pasos de 1,5 + pie.
  for (const t of tiradas.tiradas) {
    const ps = t.posiciones;
    const cabenPies = !ps.some((p) => p.cruzada) && !ps.some((a, i) => ps.some((b, j) => i !== j
      && Math.abs(a.x - b.x) < 1.15 && b.y > a.y && b.y - a.y < 1.6));
    const uy = 1.5 + (cabenPies ? 0.42 : 0.12);
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i]; const b = ps[j];
        if ((a.cruzada || b.cruzada) && a.x === b.x && a.y === b.y) continue;
        const separadas = Math.abs(a.x - b.x) * 1.2 >= 1 - 1e-9 || Math.abs(a.y - b.y) * uy >= 1.5 - 1e-9;
        assert.ok(separadas, `${t.id}: ${a.nombre} y ${b.nombre} se tapan`);
      }
    }
  }
});

test('la fecha de Bonfyr es la de Chile, también cerca de medianoche', async () => {
  const { hoyBonfyr } = await import('../js/persistencia.js');
  // 21-12 a las 02:59 UTC todavía es 20-12 en Santiago (verano, UTC−3)
  assert.equal(hoyBonfyr(new Date('2026-12-21T02:59:00Z')), '2026-12-20');
  assert.equal(hoyBonfyr(new Date('2026-12-21T03:00:00Z')), '2026-12-21');
  // En invierno Chile está en UTC−4
  assert.equal(hoyBonfyr(new Date('2026-07-15T03:59:00Z')), '2026-07-14');
  assert.equal(hoyBonfyr(new Date('2026-07-15T04:00:00Z')), '2026-07-15');
});

test('cada observación de la síntesis dice en qué se apoya', () => {
  const az = semilla(20261221);
  for (let k = 0; k < 300; k++) {
    const t = tiradas.tiradas.filter((x) => x.posiciones.length && !x.sinInterpretacion)[k % 17];
    const l = M.nuevaLectura({ tirada: t.id, posiciones: t.posiciones, idsMazo: ids, invertidas: true });
    M.barajarLectura(l);
    while (!M.completa(l)) M.elegir(l, az(l.restante.length));
    const res = interpretar(l, cartas, textos, t);
    for (const o of res.sintesis.observaciones) assert.ok(o.cartas.length > 0 || o.apoyo, `${t.id}: «${o.texto}» sin apoyo`);
    assert.ok(res.sintesis.conclusion.cartas.length > 0, `${t.id}: conclusión sin apoyo`);
  }
});
