// Tarot de Per-Favore · motor de una lectura (sin DOM: se prueba con Node).
//
// Reglas:
// - El mazo se baraja UNA vez (Fisher–Yates) y en ese momento se fija la
//   orientación de cada carta (50 % independiente si hay invertidas).
// - Elegir toma la carta exacta del lugar tocado en el mazo restante.
// - Deshacer solo vale para la última carta aún boca abajo y la devuelve a su
//   mismo lugar. Una carta revelada no se puede cambiar.
// - Nada de esto depende de animaciones: la vista solo dibuja el estado.

import { barajar, moneda } from './azar.js';

export const VERSION_MOTOR = 'motor-1';

export function nuevaLectura({ tirada, posiciones, idsMazo, invertidas = true, mazo = 'completo', pregunta = '', etiquetas = [] }) {
  if (!Array.isArray(idsMazo) || idsMazo.length === 0) throw new Error('Mazo vacío');
  if (!Array.isArray(posiciones) || posiciones.length === 0) throw new Error('La tirada no tiene posiciones');
  if (posiciones.length > idsMazo.length) throw new Error('Hay más posiciones que cartas');
  return {
    v: 1,
    tirada, mazo, pregunta, etiquetas,
    usaInvertidas: !!invertidas,
    posiciones: posiciones.map((p) => ({ ...p })),
    restante: idsMazo.slice(),        // orden actual del mazo (índice 0 = arriba)
    orientacion: {},                  // id -> true si sale invertida (fijado al barajar)
    elegidas: [],                     // [{id, invertida, desde, revelada, pos}]
    aclaratorias: [],                 // [{id, invertida, para, revelada}]
    barajado: false,
    cortes: 0,
    creada: new Date().toISOString(),
  };
}

/** Baraja el mazo restante y fija orientaciones. Solo antes de elegir. */
export function barajarLectura(l) {
  if (l.elegidas.length) throw new Error('No se puede barajar con cartas ya elegidas');
  l.restante = barajar(l.restante);
  l.orientacion = {};
  for (const id of l.restante) l.orientacion[id] = l.usaInvertidas ? moneda() : false;
  l.barajado = true;
  return l;
}

/** Corta: la parte de arriba (k cartas) pasa abajo. */
export function cortar(l, k) {
  if (l.elegidas.length) throw new Error('No se puede cortar con cartas ya elegidas');
  const n = l.restante.length;
  k = Math.max(0, Math.min(n, Math.round(k)));
  if (k === 0 || k === n) return l;
  l.restante = l.restante.slice(k).concat(l.restante.slice(0, k));
  l.cortes++;
  return l;
}

export const faltan = (l) => l.posiciones.length - l.elegidas.length;
export const completa = (l) => faltan(l) === 0;
export const siguientePosicion = (l) => l.posiciones[l.elegidas.length] || null;

/** Elige la carta que está en el índice `indice` del mazo restante. */
export function elegir(l, indice) {
  if (!l.barajado) throw new Error('Primero baraja');
  if (completa(l)) throw new Error('La tirada ya está completa');
  if (!Number.isInteger(indice) || indice < 0 || indice >= l.restante.length) throw new RangeError('Índice fuera del mazo');
  const [id] = l.restante.splice(indice, 1);
  const carta = { id, invertida: !!l.orientacion[id], desde: indice, revelada: false, pos: l.elegidas.length };
  l.elegidas.push(carta);
  return carta;
}

export function puedeDeshacer(l) {
  const u = l.elegidas[l.elegidas.length - 1];
  return !!u && !u.revelada;
}

/** Devuelve la última carta (boca abajo) a su lugar exacto. */
export function deshacer(l) {
  if (!puedeDeshacer(l)) throw new Error('No hay nada que deshacer');
  const c = l.elegidas.pop();
  l.restante.splice(c.desde, 0, c.id);
  return c;
}

export function revelar(l, i) {
  const c = l.elegidas[i];
  if (!c) throw new RangeError('Esa posición no tiene carta');
  c.revelada = true;
  return c;
}

export function revelarTodas(l) { l.elegidas.forEach((c) => { c.revelada = true; }); return l; }
export const todasReveladas = (l) => completa(l) && l.elegidas.every((c) => c.revelada) && l.aclaratorias.every((a) => a.revelada);

/** Carta aclaratoria para la posición `para`: la de arriba del mazo restante (o la del índice dado). */
export function aclaratoria(l, para, indice = 0) {
  if (!completa(l)) throw new Error('Completa la tirada antes de pedir una aclaratoria');
  if (!l.restante.length) throw new Error('No quedan cartas en el mazo');
  if (l.aclaratorias.some((a) => a.para === para)) throw new Error('Esa posición ya tiene aclaratoria');
  const [id] = l.restante.splice(Math.max(0, Math.min(indice, l.restante.length - 1)), 1);
  const a = { id, invertida: !!l.orientacion[id], para, revelada: false };
  l.aclaratorias.push(a);
  return a;
}

/** Lectura manual (mazo físico): las cartas llegan ya elegidas y reveladas. */
export function lecturaManual({ tirada, posiciones, cartas, mazo = 'completo', pregunta = '', etiquetas = [] }) {
  const ids = new Set();
  for (const c of cartas) { if (ids.has(c.id)) throw new Error('Una carta no puede salir dos veces'); ids.add(c.id); }
  if (cartas.length !== posiciones.length) throw new Error('Falta elegir cartas');
  const l = nuevaLectura({ tirada, posiciones, idsMazo: cartas.map((c) => c.id), invertidas: true, mazo, pregunta, etiquetas });
  l.barajado = true; l.manual = true; l.restante = [];
  l.elegidas = cartas.map((c, i) => ({ id: c.id, invertida: !!c.invertida, desde: i, revelada: true, pos: i }));
  for (const c of cartas) l.orientacion[c.id] = !!c.invertida;
  return l;
}

/** Copia serializable (para recuperar tras recargar). */
export const serializar = (l) => JSON.stringify(l);
export function restaurar(json) {
  const l = typeof json === 'string' ? JSON.parse(json) : json;
  if (!l || l.v !== 1 || !Array.isArray(l.elegidas) || !Array.isArray(l.restante)) throw new Error('Lectura guardada no válida');
  const vistos = new Set();
  for (const id of [...l.restante, ...l.elegidas.map((c) => c.id), ...l.aclaratorias.map((a) => a.id)]) {
    if (vistos.has(id)) throw new Error('Lectura guardada con cartas repetidas');
    vistos.add(id);
  }
  return l;
}
