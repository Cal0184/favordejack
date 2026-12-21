// Tarot de Per-Favore · motor editorial (sin DOM: se prueba con Node).
//
// Une carta + orientación + posición + modalidad. Cada papel de posición usa
// una parte distinta del contenido (tensión como obstáculo, consejo como
// consejo, recurso como aliado…), y la síntesis señala qué cartas sostienen
// cada observación. Todo es local: no hay IA ni servicios externos.

export const VERSION_INTERPRETACION = 'interp-1';

const ELEMENTO = { Copas: 'agua', Oros: 'tierra', Espadas: 'aire', Bastos: 'fuego' };
const PALO_TEMA = {
  Copas: 'las emociones y los vínculos',
  Oros: 'lo material, el trabajo y lo que se construye',
  Espadas: 'las ideas, las palabras y los conflictos',
  Bastos: 'el impulso, la voluntad y las ganas de actuar',
};
const NUMERO = {
  1: 'un comienzo', 2: 'una elección o un equilibrio', 3: 'algo que crece en compañía', 4: 'la estabilidad y sus límites',
  5: 'una sacudida o un conflicto que obliga a cambiar', 6: 'una transición hacia la armonía', 7: 'una prueba que mide la voluntad',
  8: 'movimiento y oficio', 9: 'algo a punto de culminar', 10: 'el cierre de un ciclo',
  11: 'un mensaje o un aprendizaje (las Sotas)', 12: 'la acción y el viaje (los Caballeros)',
  13: 'el dominio de lo interior (las Reinas)', 14: 'la autoridad sobre lo exterior (los Reyes)',
};
const RELACION_ELEMENTOS = {
  'agua|tierra': ['se nutren', 'el agua y la tierra se nutren: lo que se siente puede convertirse en algo concreto'],
  'aire|fuego': ['se avivan', 'el aire aviva el fuego: la idea y el impulso se empujan, para bien o para mal'],
  'agua|fuego': ['chocan', 'el agua y el fuego chocan: emoción e impulso tiran en direcciones distintas'],
  'aire|tierra': ['chocan', 'el aire y la tierra chocan: lo que se piensa cuesta aterrizarlo en hechos'],
  'agua|aire': ['se mezclan', 'el agua y el aire se mezclan como niebla: sentir y pensar se confunden'],
  'fuego|tierra': ['se templan', 'el fuego y la tierra se templan: el impulso necesita paciencia para dar fruto'],
};

// Marcos por papel. {c} = palabra clave. Se elige una variante estable por carta y posición.
const MARCOS = {
  dia: ['Hoy te acompaña «{c}».', 'La jornada se tiñe de «{c}».', 'El día trae el aire de «{c}».'],
  presente: ['Ahora mismo el centro es «{c}».', 'Hoy la situación gira en torno a «{c}».', 'Lo que está sobre la mesa es «{c}».'],
  pasado: ['En el origen de la situación está «{c}».', 'Lo que viene de atrás tiene que ver con «{c}».', 'El terreno se preparó con «{c}».'],
  futuro: ['En el corto plazo se asoma «{c}».', 'Lo que se acerca huele a «{c}».', 'Pronto puede aparecer «{c}».'],
  desenlace: ['Si nada cambia, la tendencia apunta a «{c}».', 'Hacia el final del camino se dibuja «{c}».', 'Lo que puede abrirse lleva el sello de «{c}».'],
  obstaculo: ['Lo que frena es «{c}».', 'El escollo tiene forma de «{c}».', 'Lo que se cruza en el camino es «{c}».'],
  recurso: ['A tu favor juega «{c}».', 'Cuentas con «{c}».', 'Tu apoyo aquí es «{c}».'],
  consejo: ['El consejo llega desde «{c}».', 'La carta te pide «{c}».', 'Lo que conviene hacer pasa por «{c}».'],
  raiz: ['En la base, debajo de lo visible, hay «{c}».', 'Lo que sostiene todo desde abajo es «{c}».', 'La raíz del asunto es «{c}».'],
  meta: ['Lo que se busca, o lo mejor que puede lograrse, es «{c}».', 'La meta que ilumina el asunto es «{c}».', 'En lo alto brilla «{c}».'],
  yo: ['Tu actitud se parece a «{c}».', 'Tú llegas a esto desde «{c}».', 'Tu manera de estar aquí es «{c}».'],
  otro: ['La otra parte se muestra desde «{c}».', 'Del otro lado aparece «{c}».', 'Quien está enfrente trae «{c}».'],
  entorno: ['Alrededor se mueve «{c}».', 'El ambiente que te rodea trae «{c}».', 'Las personas cercanas aportan «{c}».'],
  esperanza: ['Lo que deseas y lo que temes se mezclan en «{c}».', 'Tu esperanza, y quizá tu miedo, se llama «{c}».', 'En el fondo esperas, o temes, «{c}».'],
  oculto: ['Bajo la superficie late «{c}».', 'Lo que no se dice tiene que ver con «{c}».', 'En silencio pesa «{c}».'],
  opcion: ['Este camino trae «{c}».', 'Por aquí aparece «{c}».', 'Elegir esto acerca «{c}».'],
  mes: ['Este tramo trae «{c}».', 'Aquí se nota «{c}».', 'El tono de estas semanas es «{c}».'],
  sino: ['La carta se inclina con «{c}».', 'La respuesta viene teñida de «{c}».', 'Pesa «{c}».'],
  encargo: ['Un encargo posible: algo que tenga que ver con «{c}».', 'Alguien podría pedir un favor ligado a «{c}».', 'El trabajo que llega al gremio huele a «{c}».'],
  deuda: ['La deuda podría ser de «{c}».', 'Lo que se debe tiene que ver con «{c}».', 'Pesa un favor pendiente de «{c}».'],
  aliado: ['Un aliado posible lleva el rasgo de «{c}».', 'Puede echar una mano alguien con «{c}».', 'La ayuda podría llegar como «{c}».'],
  precio: ['El precio podría ser «{c}».', 'Cumplir costará «{c}».', 'Lo que se paga es «{c}».'],
};

const hash = (s) => { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const elegirVariante = (lista, clave) => lista[hash(clave) % lista.length];
const minus = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** Qué campos del contenido usa cada papel (en orden). */
function camposPorRol(rol, o) {
  switch (rol) {
    case 'dia': return ['significado', 'consejo'];
    case 'presente': return ['significado', 'tension'];
    case 'pasado': case 'raiz': case 'entorno': case 'otro': return ['significado'];
    case 'futuro': case 'desenlace': case 'meta': return ['desenlace'];
    case 'obstaculo': case 'precio': return ['tension'];
    case 'recurso': case 'aliado': return ['recurso'];
    case 'consejo': return ['consejo'];
    case 'yo': case 'oculto': return ['significado', 'pregunta'];
    case 'esperanza': return [o.tono === 'favorable' ? 'recurso' : 'tension'];
    case 'opcion': return [o.tono === 'favorable' ? 'recurso' : 'tension'];
    case 'mes': return ['breve'];
    case 'sino': return ['sino_motivo'];
    case 'encargo': return ['personaje'];
    case 'deuda': return ['significado'];
    default: return ['significado', 'consejo'];
  }
}
const PREFIJO = { tension: 'Atención: ', pregunta: 'Para pensar: ' };

/** Nombre corto para citar una carta: «Seis de Espadas (invertida)». */
export const citar = (c) => `${c.nombre}${c.invertida ? ' (invertida)' : ''}`;

/**
 * Lee una tirada.
 * @param lectura  estado del motor (posiciones, elegidas, aclaratorias…)
 * @param cartas   Map id -> carta de mazo.json
 * @param textos   objeto id -> interpretación (interpretaciones.json → cartas)
 * @param tirada   definición de la tirada (tiradas.json)
 */
export function interpretar(lectura, cartas, textos, tirada = {}) {
  const sinInterp = !!(tirada.sinInterpretacion || lectura.sinInterpretacion);
  const items = lectura.elegidas.map((e, i) => {
    const pos = lectura.posiciones[i] || { nombre: `Carta ${i + 1}`, rol: 'presente' };
    const carta = cartas.get(e.id);
    const t = textos[e.id];
    if (!carta || !t) throw new Error(`Falta la carta ${e.id} en el catálogo`);
    const o = e.invertida ? t.invertido : t.derecho;
    return { i, pos, e, carta, t, o, rol: pos.rol || 'presente', nombre: carta.nombre, invertida: e.invertida, palo: carta.palo, arcano: carta.arcano, valor: carta.valor };
  });

  const res = {
    motor: VERSION_INTERPRETACION,
    modo: sinInterp ? 'ninguna' : (tirada.narrativa ? 'narrativa' : (tirada.sino ? 'sino' : 'normal')),
    cartas: [],
    breve: { lineas: [], conclusion: '' },
    sintesis: { observaciones: [], conclusion: null },
  };

  for (const it of items) {
    const ac = (lectura.aclaratorias || []).find((a) => a.para === it.i);
    const base = {
      pos: it.i, posicion: it.pos.nombre, rol: it.rol, desc: it.pos.desc || '',
      id: it.e.id, nombre: it.nombre, invertida: it.invertida,
      cruzada: !!it.pos.cruzada,
    };
    if (sinInterp) { res.cartas.push(base); continue; }
    const clave = it.o.claves[0];
    const marco = (MARCOS[it.rol] || MARCOS.presente);
    const frase = elegirVariante(marco, `${it.e.id}|${it.rol}|${it.invertida}`).replace('{c}', minus(clave));
    const cuerpo = camposPorRol(it.rol, it.o).map((f) => (PREFIJO[f] || '') + it.o[f]).join(' ');
    const entrada = {
      ...base,
      titulo: `${it.pos.nombre}: ${citar(it)}`,
      texto: `${frase} ${cuerpo}`,
      claves: it.o.claves,
      breve: it.o.breve,
      pregunta: it.o.pregunta,
      personaje: it.o.personaje,
      tono: it.o.tono,
      orientacionTexto: it.invertida ? 'Invertida: la energía llega bloqueada, retrasada o vivida hacia dentro.' : 'Al derecho.',
    };
    if (it.pos.cruzada) entrada.nota = 'Colocada en cruz: el giro es solo de colocación. Se lee ' + (it.invertida ? 'invertida' : 'al derecho') + ', tal como salió.';
    if (ac) {
      const ca = cartas.get(ac.id); const ta = textos[ac.id];
      const oa = ac.invertida ? ta.invertido : ta.derecho;
      entrada.aclaratoria = { id: ac.id, nombre: ca.nombre, invertida: ac.invertida, texto: `Aclaratoria: ${citar({ nombre: ca.nombre, invertida: ac.invertida })}. ${oa.breve} ${oa.consejo}` };
    }
    res.cartas.push(entrada);
    res.breve.lineas.push(`${it.pos.nombre}: ${citar(it)}. ${it.o.breve}`);
  }
  if (sinInterp) return res;

  if (res.modo === 'sino') res.sino = calcularSiNo(items, tirada, lectura);
  const obs = res.sintesis.observaciones;
  const nom = (it) => citar(it);

  // 1. Palos y Arcanos Mayores
  const menores = items.filter((x) => x.arcano === 'menor');
  const mayores = items.filter((x) => x.arcano === 'mayor');
  if (items.length >= 3) {
    const cuenta = {};
    for (const x of menores) (cuenta[x.palo] ||= []).push(x);
    const [paloTop, lista] = Object.entries(cuenta).sort((a, b) => b[1].length - a[1].length)[0] || [];
    if (lista && lista.length >= 2 && lista.length / items.length >= 0.4) {
      obs.push({ texto: `Predominan las ${paloTop} (${lista.length} de ${items.length}): el asunto se juega sobre todo en ${PALO_TEMA[paloTop]}.`, cartas: lista.map(nom) });
    }
    const faltantes = ['Copas', 'Oros', 'Espadas', 'Bastos'].filter((p) => !cuenta[p]);
    if (items.length >= 6 && faltantes.length === 1) {
      obs.push({ texto: `No aparece ninguna carta de ${faltantes[0]}: quizá falta prestar atención a ${PALO_TEMA[faltantes[0]]}.`, cartas: [], apoyo: `ninguna de las ${items.length} cartas es de ${faltantes[0]}` });
    }
    if (mayores.length >= 2 && mayores.length / items.length >= 0.34) {
      obs.push({ texto: `Hay ${mayores.length} Arcanos Mayores: no es un asunto pasajero, sino una etapa con peso propio que conviene tomarse en serio.`, cartas: mayores.map(nom) });
    } else if (items.length >= 5 && mayores.length === 0) {
      obs.push({ texto: 'No sale ningún Arcano Mayor: todo está en tus manos y en decisiones cotidianas, sin grandes fuerzas de por medio.', cartas: [], apoyo: `las ${items.length} cartas son Arcanos Menores` });
    }
    const inv = items.filter((x) => x.invertida);
    if (inv.length >= 2 && inv.length / items.length > 0.5) {
      obs.push({ texto: `Más de la mitad sale invertida (${inv.length} de ${items.length}): mucha energía está bloqueada o vivida hacia dentro; antes de empujar fuera, revisa qué te retiene.`, cartas: inv.map(nom) });
    }
    // Números repetidos
    const porValor = {};
    for (const x of menores) (porValor[x.valor] ||= []).push(x);
    for (const [v, l] of Object.entries(porValor)) {
      if (l.length >= 2) obs.push({ texto: `El número se repite (${l.length} cartas de valor ${v > 10 ? 'de corte' : v}): insiste en ${NUMERO[v]}.`, cartas: l.map(nom) });
    }
    const corte = menores.filter((x) => x.valor >= 11);
    if (corte.length >= 2) obs.push({ texto: `Aparecen ${corte.length} figuras de la corte: hay varias personas (o actitudes) en juego, y no todas quieren lo mismo.`, cartas: corte.map(nom) });
  }

  // 2. Relaciones entre papeles
  const porRol = (r) => items.filter((x) => x.rol === r);
  const obst = porRol('obstaculo')[0]; const rec = porRol('recurso')[0] || porRol('aliado')[0];
  if (obst && rec) {
    const mismo = obst.palo && obst.palo === rec.palo;
    obs.push({
      texto: `${nom(obst)} frena con «${minus(obst.o.claves[0])}», mientras ${nom(rec)} ofrece «${minus(rec.o.claves[0])}». `
        + (mismo ? `Las dos son de ${obst.palo}: el problema y la solución hablan el mismo idioma, así que la salida está en el mismo terreno.`
          : `La salida pasa por apoyarte en lo segundo para atravesar lo primero.`),
      cartas: [nom(obst), nom(rec)],
    });
  }
  const ini = porRol('presente')[0] || porRol('pasado')[0];
  const fin = porRol('desenlace')[porRol('desenlace').length - 1];
  if (ini && fin && ini !== fin) {
    const a = ini.o.tono; const b = fin.o.tono;
    let t;
    if (a === 'exigente' && b === 'favorable') t = 'el recorrido mejora: lo que hoy cuesta puede desembocar en algo más amable.';
    else if (a === 'favorable' && b === 'exigente') t = 'cuidado con la inercia: lo que hoy parece fácil puede complicarse si no se atiende a tiempo.';
    else if (a === 'exigente' && b === 'exigente') t = 'el camino pide esfuerzo de principio a fin; mejor saberlo y repartir fuerzas.';
    else if (a === 'favorable' && b === 'favorable') t = 'la corriente acompaña de principio a fin; el riesgo es confiarse.';
    else t = 'el cambio de tono es suave: el resultado dependerá más de tus decisiones que de la suerte.';
    obs.push({ texto: `De ${nom(ini)} a ${nom(fin)}: ${t}`, cartas: [nom(ini), nom(fin)] });
  }
  const cons = porRol('consejo')[0];
  if (cons && fin) obs.push({ texto: `Seguir el consejo de ${nom(cons)} («${minus(cons.o.claves[0])}») es lo que más puede inclinar ${nom(fin)} a tu favor.`, cartas: [nom(cons), nom(fin)] });
  const yo = porRol('yo')[0]; const otro = porRol('otro')[0];
  if (yo && otro) obs.push({ texto: relacionDos(yo, otro, 'Entre tú y la otra parte'), cartas: [nom(yo), nom(otro)] });
  const raiz = porRol('raiz')[0]; const meta = porRol('meta')[0];
  if (raiz && meta && tirada.id === 'celta') obs.push({ texto: `La raíz (${nom(raiz)}) y la corona (${nom(meta)}) muestran lo que hay debajo y lo que se persigue: ${raiz.o.tono === meta.o.tono ? 'van en la misma dirección.' : 'no van en la misma dirección, y esa distancia explica parte de la tensión.'}`, cartas: [nom(raiz), nom(meta)] });
  const opciones = porRol('opcion');
  if (opciones.length >= 2) {
    const [a, b] = opciones;
    const fa = a.o.tono === 'favorable'; const fb = b.o.tono === 'favorable';
    obs.push({ texto: fa === fb ? `${nom(a)} y ${nom(b)} pesan parecido: ninguna opción es claramente mejor; elige por lo que de verdad buscas, no por miedo.` : `${fa ? nom(a) : nom(b)} se ve más despejado que ${fa ? nom(b) : nom(a)}, aunque «más fácil» no siempre es «mejor».`, cartas: [nom(a), nom(b)] });
  }

  // 3. Balance general
  if (items.length >= 3) {
    const favorables = items.filter((x) => x.o.tono === 'favorable');
    const exigentes = items.filter((x) => x.o.tono === 'exigente');
    if (favorables.length >= exigentes.length + 2) obs.push({ texto: 'El conjunto es más luminoso que oscuro: hay más puertas abiertas que cerradas.', cartas: favorables.map(nom) });
    else if (exigentes.length >= favorables.length + 2) obs.push({ texto: 'El conjunto es exigente: no habla de fracaso, sino de un tramo que pide cuidado y paciencia.', cartas: exigentes.map(nom) });
  }

  // 4. Conclusión concreta
  const peso = (x) => (x.arcano === 'mayor' ? 3 : x.valor >= 11 ? 2 : 1);
  const guia = cons || [...items].sort((a, b) => peso(b) - peso(a) || a.i - b.i)[0];
  let conclusion;
  if (res.modo === 'narrativa') {
    const g = (r) => porRol(r)[0];
    const partes = [];
    if (g('encargo')) partes.push(`alguien pide un favor ligado a «${minus(g('encargo').o.claves[0])}»`);
    if (g('deuda')) partes.push(`detrás pesa una deuda de «${minus(g('deuda').o.claves[0])}»`);
    if (g('aliado')) partes.push(`puede ayudar alguien con «${minus(g('aliado').o.claves[0])}»`);
    if (g('precio')) partes.push(`costará «${minus(g('precio').o.claves[0])}»`);
    if (g('desenlace')) partes.push(`y podría acabar en «${minus(g('desenlace').o.claves[0])}»`);
    conclusion = `Semilla de escena: ${partes.join('; ')}. Son posibilidades narrativas: el DM decide qué encaja con la campaña.`;
  } else if (res.modo === 'sino') {
    conclusion = res.sino.texto;
  } else {
    conclusion = `${guia.o.consejo}`;
    if (fin && fin !== guia) conclusion += ` Si lo haces, la tendencia de ${nom(fin)} gana terreno.`;
  }
  res.sintesis.conclusion = { texto: conclusion, cartas: res.modo === 'narrativa' ? items.map(nom) : [nom(guia)].concat(fin && fin !== guia ? [nom(fin)] : []) };
  res.breve.conclusion = conclusion;
  return res;
}

function relacionDos(a, b, sujeto) {
  const ea = a.palo ? ELEMENTO[a.palo] : null; const eb = b.palo ? ELEMENTO[b.palo] : null;
  if (!ea || !eb) {
    const may = a.arcano === 'mayor' ? a : b;
    return `${sujeto} pesa ${citar(may)}, un Arcano Mayor: el vínculo toca algo más grande que el día a día.`;
  }
  if (ea === eb) return `${sujeto} hay afinidad: las dos cartas son de ${a.palo} y hablan el mismo idioma, aunque eso también puede duplicar sus defectos.`;
  const k = [ea, eb].sort().join('|');
  const r = RELACION_ELEMENTOS[k];
  return `${sujeto}, ${r ? r[1] : 'las energías son distintas'}.`;
}

/** Sí / no / matiz según el criterio editorial de cada carta. */
export function calcularSiNo(items, tirada, lectura) {
  const voto = (x) => x.o.sino;
  const etiqueta = { si: 'Sí', no: 'No', matiz: 'Depende' };
  if (tirada.balanza) {
    const i = Number.isInteger(lectura.fiel) ? lectura.fiel : null;
    if (i === null || !items[i]) return { valor: null, texto: 'Elige cuál de los dos platillos da la respuesta.', votos: items.map(voto) };
    const x = items[i]; const otro = items[1 - i];
    return {
      valor: voto(x), votos: items.map(voto), fiel: i,
      texto: `${etiqueta[voto(x)]}, con matices. ${citar(x)} inclina la balanza: ${x.o.sino_motivo} En el otro platillo queda ${citar(otro)}, que recuerda lo que está en juego: ${minus(otro.o.breve)}`,
    };
  }
  if (items.length === 1) {
    const x = items[0];
    const v = voto(x);
    return { valor: v, votos: [v], texto: `${etiqueta[v]}${v === 'matiz' ? '' : ', como tendencia'}. ${x.o.sino_motivo}` };
  }
  const votos = items.map(voto);
  const si = votos.filter((v) => v === 'si').length; const no = votos.filter((v) => v === 'no').length;
  let valor;
  if (si > no && si >= 2) valor = 'si';
  else if (no > si && no >= 2) valor = 'no';
  else if (si === no && si > 0) valor = votos[1] === 'matiz' ? 'matiz' : votos[1]; // la carta central desempata
  else valor = 'matiz';
  const centro = items[1];
  const texto = valor === 'matiz'
    ? `Depende. Los votos no se ponen de acuerdo (${si} sí, ${no} no, ${votos.length - si - no} con matiz). ${citar(centro)} señala de qué depende: ${centro.o.sino_motivo}`
    : `${etiqueta[valor]}, como tendencia (${si} sí, ${no} no, ${votos.length - si - no} con matiz)${si === no ? '; desempata la carta central' : ''}. ${citar(centro)}: ${centro.o.sino_motivo}`;
  return { valor, votos, texto };
}

/** Texto completo para narración o para copiar. */
export function textoPlano(res, ampliada = true) {
  if (res.modo === 'ninguna') return res.cartas.map((c) => `${c.posicion}: ${citar(c)}.`).join('\n');
  const partes = [];
  if (res.sino) partes.push(res.sino.texto);
  if (ampliada) {
    for (const c of res.cartas) partes.push(`${c.titulo}. ${c.texto}${c.aclaratoria ? ' ' + c.aclaratoria.texto : ''}`);
    for (const o of res.sintesis.observaciones) partes.push(o.texto);
  } else {
    partes.push(...res.breve.lineas);
  }
  partes.push(`En resumen: ${res.sintesis.conclusion.texto}`);
  return partes.join('\n\n');
}
