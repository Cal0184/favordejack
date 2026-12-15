/*
 * Clase comodín «Sin decidir» (v3.1). Permite usar la Forja sin haber elegido clase:
 * mejoras estándar a los niveles 4, 8, 12, 16 y 19, sin rasgos especiales y sin
 * descartar dotes por competencias o conjuros (se asume que podrías tenerlas).
 * Se carga después de classes.js, tanto en la página como en el worker.
 */
if (typeof DND_CLASSES !== 'undefined') {
  DND_CLASSES['sin-decidir'] = { en: 'Undecided', es: 'Clase sin decidir', url: '', src: '—', cat: 'official', hidden: true,
    asi: [4, 8, 12, 16, 19], spellcasting: true, armor: ['light', 'medium', 'heavy', 'shield'], martial: true,
    mc: { all: {} }, mcArmor: [], mcMartial: false, suggested: {}, subclasses: [] };
}
