// Tarot de Per-Favore · azar uniforme.
// Usa crypto.getRandomValues con rechazo (sin sesgo de módulo). Se puede
// inyectar otra fuente (pruebas repetibles) con fuenteAzar().

let fuente = (n) => {
  const max = 0x100000000; // 2^32
  const limite = max - (max % n);
  const buf = new Uint32Array(1);
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] < limite) return buf[0] % n;
  }
};

/** Cambia la fuente de azar (solo pruebas). f(n) debe devolver un entero en [0, n). */
export function fuenteAzar(f) { const antes = fuente; fuente = f; return antes; }

/** Entero uniforme en [0, n). */
export function azar(n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('azar(n): n debe ser un entero ≥ 1');
  return fuente(n);
}

/** Moneda al 50 %. */
export function moneda() { return azar(2) === 1; }

/** Fisher–Yates: devuelve una copia barajada sin reemplazo. */
export function barajar(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = azar(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Generador repetible (mulberry32) para pruebas: devuelve f(n). */
export function semilla(s) {
  let t = s >>> 0;
  return (n) => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    const x = ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    return Math.floor(x * n);
  };
}
