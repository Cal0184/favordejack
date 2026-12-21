// Tarot de Per-Favore · exportar la tirada como imagen PNG (solo en el
// navegador; no se publica nada). Por defecto no incluye pregunta, notas ni
// personaje: se activan a mano en el diálogo.

import { cargarImagen } from './mesa.js';

export async function imagenTirada({ titulo, fecha, cartas, pregunta = '', personaje = '', reverso }) {
  const xs = cartas.map((c) => c.x); const ys = cartas.map((c) => c.y);
  const minX = Math.min(...xs); const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX; const spanY = Math.max(...ys) - minY;
  const cw = Math.max(110, Math.min(260, 1500 / (spanX * 1.2 + 1.3), 1250 / (spanY * 1.92 + 1.95)));
  const ux = cw * 1.2; const uy = cw * 1.92;
  const margen = 70; const cabecera = 120 + (pregunta ? 46 : 0); const pie = 60;
  const W = Math.round(Math.max(900, spanX * ux + cw + margen * 2));
  const H = Math.round(cabecera + spanY * uy + cw * 1.5 + cw * 0.42 + pie + 30);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  // Paño y madera
  const fondo = g.createRadialGradient(W / 2, H * 0.4, 40, W / 2, H * 0.45, Math.max(W, H) * 0.75);
  fondo.addColorStop(0, '#24392f'); fondo.addColorStop(0.6, '#17241f'); fondo.addColorStop(1, '#0c1411');
  g.fillStyle = '#2a1b12'; g.fillRect(0, 0, W, H);
  g.fillStyle = fondo; g.fillRect(14, 14, W - 28, H - 28);
  g.strokeStyle = '#7a5b33'; g.lineWidth = 2; g.strokeRect(20, 20, W - 40, H - 40);
  const luz = g.createRadialGradient(W / 2, H * 0.42, 10, W / 2, H * 0.42, W * 0.5);
  luz.addColorStop(0, 'rgba(255,214,150,.18)'); luz.addColorStop(1, 'rgba(255,214,150,0)');
  g.fillStyle = luz; g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.fillStyle = '#efe4c8'; g.font = '600 40px Cinzel, Georgia, serif';
  g.fillText(titulo, W / 2, 72);
  g.fillStyle = '#c9bba0'; g.font = '22px "EB Garamond", Georgia, serif';
  g.fillText(['Tarot de Per-Favore', fecha, personaje].filter(Boolean).join(' · '), W / 2, 104);
  if (pregunta) { g.font = 'italic 24px "EB Garamond", Georgia, serif'; g.fillStyle = '#efe6d4'; g.fillText(`«${pregunta}»`, W / 2, 146, W - 120); }
  const ancho = spanX * ux + cw; const x0 = (W - ancho) / 2; const y0 = cabecera + 10;
  const imgs = await Promise.all(cartas.map((c) => cargarImagen(c.src).catch(() => null)));
  for (const [k, c] of cartas.entries()) {
    const x = x0 + (c.x - minX) * ux; const y = y0 + (c.y - minY) * uy;
    g.save();
    g.translate(x + cw / 2, y + cw * 0.75);
    if (c.rot) g.rotate((c.rot * Math.PI) / 180);
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 18; g.shadowOffsetY = 8;
    g.fillStyle = '#2a2018'; redondeado(g, -cw / 2, -cw * 0.75, cw, cw * 1.5, cw * 0.06); g.fill();
    g.shadowColor = 'transparent';
    g.save(); redondeado(g, -cw / 2, -cw * 0.75, cw, cw * 1.5, cw * 0.06); g.clip();
    if (c.invertida) g.rotate(Math.PI);
    if (imgs[k]) g.drawImage(imgs[k], -cw / 2, -cw * 0.75, cw, cw * 1.5);
    g.restore(); g.restore();
    if (!c.rot) {
      g.fillStyle = '#efe4c8'; g.font = `600 ${Math.round(cw * 0.12)}px Cinzel, Georgia, serif`;
      g.fillText(c.nombre + (c.invertida ? ' ↺' : ''), x + cw / 2, y + cw * 1.5 + cw * 0.15, cw * 1.25);
      g.fillStyle = '#c9bba0'; g.font = `${Math.round(cw * 0.1)}px "EB Garamond", Georgia, serif`;
      g.fillText(c.posicion, x + cw / 2, y + cw * 1.5 + cw * 0.29, cw * 1.3);
    } else {
      g.fillStyle = '#efe4c8'; g.font = `600 ${Math.round(cw * 0.1)}px Cinzel, Georgia, serif`;
      g.fillText(`${c.posicion}: ${c.nombre}${c.invertida ? ' ↺' : ''}`, x + cw / 2, y - cw * 0.08, cw * 2);
    }
  }
  g.fillStyle = '#8f8068'; g.font = '18px "EB Garamond", Georgia, serif';
  g.fillText('↺ = invertida · bonfyr.cl', W / 2, H - 34);
  return new Promise((r) => cv.toBlob((b) => r(b), 'image/png'));
}

function redondeado(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

export function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
