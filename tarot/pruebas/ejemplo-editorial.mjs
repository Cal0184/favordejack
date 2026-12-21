// Tarot de Per-Favore · genera el ejemplo editorial con el motor real.
// Uso: node tarot/pruebas/ejemplo-editorial.mjs > docs/tarot/EJEMPLO-EDITORIAL.md
//
// Tamara (Seis de Espadas) como obstáculo frente a como consejo, e Iván Greco
// (Rey de Bastos) invertido frente a al derecho como aliado, con una tercera
// carta (La Estrella). Se reproduce en la web con «Mi mazo físico» y tres
// cartas configuradas con esos papeles.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as M from '../js/motor.js';
import { interpretar, textoPlano } from '../js/interpretacion.js';

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const leer = (p) => JSON.parse(readFileSync(path.join(raiz, p), 'utf8'));
const mazo = leer('mazo/mazo.json');
const textos = leer('datos/interpretaciones.json').cartas;
const tiradas = leer('datos/tiradas.json');
const cartas = new Map(mazo.cartas.map((c) => [c.id, c]));
const fisica = tiradas.tiradas.find((t) => t.id === 'fisica');

const TAMARA = 'espadas-06-seis-de-espadas';
const IVAN = 'bastos-14-rey-de-bastos';
const ESTRELLA = 'mayores-17-la-estrella';

function leerTres(primera, rolPrimera, ivanInvertido) {
  const posiciones = [
    { id: 'c1', nombre: primera, rol: rolPrimera, desc: '', x: 0, y: 0 },
    { id: 'c2', nombre: 'El aliado', rol: 'recurso', desc: '', x: 1, y: 0 },
    { id: 'c3', nombre: 'Hacia dónde va', rol: 'desenlace', desc: '', x: 2, y: 0 },
  ];
  const l = M.lecturaManual({ tirada: 'fisica', posiciones, cartas: [{ id: TAMARA, invertida: false }, { id: IVAN, invertida: ivanInvertido }, { id: ESTRELLA, invertida: false }] });
  return interpretar(l, cartas, textos, fisica);
}

const a = leerTres('Lo que frena', 'obstaculo', true);
const b = leerTres('El consejo', 'consejo', false);

const bloque = (res) => [
  ...res.cartas.map((c) => `**${c.posicion}: ${c.nombre}${c.invertida ? ' (invertida)' : ''}**\n\n> ${c.texto}`),
  '**Lo que cuentan juntas**',
  ...res.sintesis.observaciones.map((o) => `- ${o.texto} _Se apoya en: ${o.cartas.length ? o.cartas.join(', ') : o.apoyo}._`),
  `- **Conclusión.** ${res.sintesis.conclusion.texto} _Se apoya en: ${res.sintesis.conclusion.cartas.join(', ')}._`,
].join('\n\n');

const iguales = (x, y) => (x === y ? 'IGUALES (fallo)' : 'distintos');
console.log(`# Ejemplo editorial generado por el motor

Generado con \`node tarot/pruebas/ejemplo-editorial.mjs\` (motor ${a.motor}); no está escrito a mano.
Las mismas tres cartas cambian de sentido según el puesto y la orientación:

- **Seis de Espadas (Tamara)** como obstáculo usa su *tensión*; como consejo usa su *consejo*.
- **Rey de Bastos (Iván Greco)** como aliado usa su faceta de *recurso*, que no es la misma al derecho que invertido.
- **La Estrella** queda igual en las dos lecturas, como control.

Para verlo en la web: Tiradas → «Mi mazo físico» → Configurar cartas: 3 cartas con los papeles
«Obstáculo» (o «Consejo»), «Recurso o aliado» y «Desenlace»; después «Elegir mis cartas».

## Lectura A · Tamara frena, Iván invertido acompaña

${bloque(a)}

## Lectura B · Tamara aconseja, Iván al derecho acompaña

${bloque(b)}

## Comprobación

| Qué se compara | Resultado |
|---|---|
| Seis de Espadas como obstáculo frente a como consejo | ${iguales(a.cartas[0].texto, b.cartas[0].texto)} |
| Rey de Bastos invertido frente a al derecho, como aliado | ${iguales(a.cartas[1].texto, b.cartas[1].texto)} |
| La Estrella (control, mismo puesto y orientación) | ${a.cartas[2].texto === b.cartas[2].texto ? 'igual, como debe' : 'distinta (revisar)'} |
| La síntesis cambia con el conjunto | ${iguales(textoPlano(a, true), textoPlano(b, true))} |

La prueba automática equivalente está en \`tarot/pruebas/motor.test.mjs\` («prueba editorial»).`);
