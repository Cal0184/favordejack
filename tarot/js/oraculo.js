// Tarot de Per-Favore · oráculo local de seguimiento.
// Responde con reglas fijas sobre las cartas y posiciones de UNA lectura ya
// hecha. No entiende texto libre ni llama a ningún servicio: lo dice la interfaz.

import { citar } from './interpretacion.js';

export const PREGUNTAS = [
  { id: 'peso', texto: '¿Qué carta pesa más?' },
  { id: 'consejo', texto: '¿Qué me aconseja la tirada?' },
  { id: 'vigilar', texto: '¿Qué debo vigilar?' },
  { id: 'favor', texto: '¿Qué tengo a favor?' },
  { id: 'relacion', texto: '¿Cómo se relacionan dos cartas?', necesitaDos: true },
  { id: 'personaje', texto: 'Llévalo a mi personaje' },
  { id: 'frase', texto: 'Dímelo en una frase' },
  { id: 'preguntas', texto: '¿Qué preguntas me deja?' },
];

const ELEMENTO = { Copas: 'agua', Oros: 'tierra', Espadas: 'aire', Bastos: 'fuego' };

/**
 * @param id      pregunta de PREGUNTAS
 * @param res     resultado de interpretar()
 * @param cartas  Map id -> carta (para palo y arcano)
 * @param extra   {a, b} índices para 'relacion'
 * @returns {texto, cartas:[nombres]}
 */
export function responder(id, res, cartas, extra = {}) {
  const lista = res.cartas.map((c) => ({ ...c, meta: cartas.get(c.id) }));
  if (!lista.length || res.modo === 'ninguna') return { texto: 'Esta tirada se hizo sin interpretación: el oráculo no tiene nada que añadir.', cartas: [] };
  const peso = (c) => (c.meta.arcano === 'mayor' ? 3 : c.meta.valor >= 11 ? 2 : 1) + (c.tono === 'exigente' ? 0.5 : 0);
  const ordenadas = [...lista].sort((a, b) => peso(b) - peso(a) || a.pos - b.pos);
  switch (id) {
    case 'peso': {
      const c = ordenadas[0];
      const por = c.meta.arcano === 'mayor' ? 'es un Arcano Mayor' : c.meta.valor >= 11 ? 'es una figura de la corte, una persona o actitud concreta' : 'es la más cargada de tensión';
      return { texto: `${citar(c)}, en «${c.posicion}», porque ${por}. ${c.breve} ${c.pregunta}`, cartas: [citar(c)] };
    }
    case 'consejo': {
      const c = lista.find((x) => x.rol === 'consejo') || ordenadas[0];
      const t = c.rol === 'consejo' ? c.texto : `Ninguna posición es de consejo, así que hablo desde la carta con más peso, ${citar(c)}. ${c.claves.slice(0, 3).join(', ')}.`;
      return { texto: `${t} ${res.sintesis.conclusion.texto}`, cartas: [citar(c)] };
    }
    case 'vigilar': {
      const ex = lista.filter((x) => x.tono === 'exigente');
      if (!ex.length) return { texto: 'Ninguna carta sale con tono exigente. Lo único que vigilar es la tentación de confiarse.', cartas: [] };
      return { texto: ex.slice(0, 2).map((c) => `${citar(c)} (${c.posicion}): ${c.pregunta}`).join(' '), cartas: ex.slice(0, 2).map(citar) };
    }
    case 'favor': {
      const fv = lista.filter((x) => x.tono === 'favorable');
      if (!fv.length) return { texto: 'Ninguna carta sale con tono claramente favorable. Tu recurso es la propia lectura: saber dónde aprieta te da ventaja.', cartas: [] };
      return { texto: fv.slice(0, 2).map((c) => `${citar(c)} en «${c.posicion}»: ${c.claves.slice(0, 3).join(', ')}.`).join(' '), cartas: fv.slice(0, 2).map(citar) };
    }
    case 'relacion': {
      const a = lista[extra.a ?? 0]; const b = lista[extra.b ?? 1];
      if (!a || !b || a === b) return { texto: 'Elige dos cartas distintas de la tirada.', cartas: [] };
      const ea = a.meta.palo ? ELEMENTO[a.meta.palo] : 'arcano'; const eb = b.meta.palo ? ELEMENTO[b.meta.palo] : 'arcano';
      let rel;
      if (ea === 'arcano' || eb === 'arcano') rel = 'una de las dos es un Arcano Mayor: marca el tema de fondo y la otra muestra cómo se vive en lo cotidiano';
      else if (ea === eb) rel = `comparten elemento (${ea}): se refuerzan, para bien y para mal`;
      else if ([ea, eb].sort().join() === 'agua,tierra' || [ea, eb].sort().join() === 'aire,fuego') rel = `${ea} y ${eb} se alimentan: una hace crecer a la otra`;
      else if ([ea, eb].sort().join() === 'agua,fuego' || [ea, eb].sort().join() === 'aire,tierra') rel = `${ea} y ${eb} se contradicen: hay que elegir cuál manda`;
      else rel = `${ea} y ${eb} se mezclan sin chocar del todo`;
      const tonos = a.tono === b.tono ? 'Además tienen el mismo tono, así que empujan en la misma dirección.' : 'Sus tonos difieren: una abre y la otra pide cuidado; la lectura está en el equilibrio entre ambas.';
      return { texto: `${citar(a)} («${a.posicion}») y ${citar(b)} («${b.posicion}»): ${rel}. ${tonos}`, cartas: [citar(a), citar(b)] };
    }
    case 'personaje':
      return { texto: lista.slice(0, 4).map((c) => `${c.posicion}: ${c.personaje}`).join(' '), cartas: lista.slice(0, 4).map(citar) };
    case 'frase':
      return { texto: res.sintesis.conclusion.texto.split(/(?<=\.)\s/)[0], cartas: res.sintesis.conclusion.cartas };
    case 'preguntas':
      return { texto: lista.slice(0, 3).map((c) => c.pregunta).join(' '), cartas: lista.slice(0, 3).map(citar) };
    default:
      return { texto: 'No conozco esa pregunta.', cartas: [] };
  }
}
