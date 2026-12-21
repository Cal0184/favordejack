// Tarot de Per-Favore · efectos de sonido sintetizados en el navegador
// (Web Audio). Son propios: no hay archivos de audio ni licencias de terceros.
// Apagados por defecto; no tocan la música del Hub ni ningún otro <audio>.

let ctx = null;
let maestro = null;
let activo = false;
let volumen = 0.5;

function asegurar() {
  if (!activo) return null;
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    maestro = ctx.createGain();
    maestro.gain.value = volumen * 0.6;
    maestro.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function configurarSonido(on, vol) {
  activo = !!on; volumen = Math.max(0, Math.min(1, vol ?? volumen));
  if (maestro) maestro.gain.value = volumen * 0.6;
  if (!activo && ctx) ctx.suspend().catch(() => {});
}

function ruido(dur, filtro = 2400, ganancia = 0.25, cuando = 0) {
  const c = asegurar(); if (!c) return;
  const n = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = filtro; f.Q.value = 0.9;
  const g = c.createGain(); g.gain.value = ganancia;
  src.connect(f).connect(g).connect(maestro);
  src.start(c.currentTime + cuando);
}

function tono(freq, dur, tipo = 'sine', ganancia = 0.12, cuando = 0) {
  const c = asegurar(); if (!c) return;
  const o = c.createOscillator(); o.type = tipo; o.frequency.value = freq;
  const g = c.createGain();
  const t = c.currentTime + cuando;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(ganancia, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(maestro); o.start(t); o.stop(t + dur + 0.05);
}

export const sonidos = {
  asentar() { ruido(0.12, 300, 0.5); },
  barajar() { for (let i = 0; i < 14; i++) ruido(0.05, 2600 + Math.random() * 900, 0.18, i * 0.045); },
  cortar() { ruido(0.09, 1400, 0.3); ruido(0.08, 900, 0.25, 0.12); },
  deslizar() { ruido(0.18, 1800, 0.14); },
  colocar() { ruido(0.06, 500, 0.35); },
  girar() { ruido(0.14, 3200, 0.12); },
  mayor() { tono(523.25, 1.2, 'sine', 0.06); tono(783.99, 1.4, 'sine', 0.045, 0.08); tono(1046.5, 1.6, 'triangle', 0.03, 0.16); },
  recoger() { for (let i = 0; i < 6; i++) ruido(0.05, 1500, 0.15, i * 0.06); },
};
