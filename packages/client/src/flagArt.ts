import type { FlagEmblem, FlagSpec } from '@worldwar/sim';

export const FLAG_W = 640, FLAG_H = 480;
const images = new Map<string, Promise<HTMLImageElement>>();
const flagImage = (iso: string) => {
  let p = images.get(iso);
  if (!p) images.set(iso, (p = (async () => { const i = new Image(); i.src = `${import.meta.env.BASE_URL}flags/${iso}.svg`; await i.decode(); return i; })()));
  return p;
};
export const flagKey = (f: FlagSpec) => JSON.stringify(f);

/** Dibuja la bandera plana que después se usa como tejido. */
export async function paintFlag(f: FlagSpec): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas'); c.width = FLAG_W; c.height = FLAG_H;
  const x = c.getContext('2d')!;
  x.fillStyle = '#d9dde3'; x.fillRect(0, 0, FLAG_W, FLAG_H);
  if (f.kind === 'country') { if (f.iso) try { x.drawImage(await flagImage(f.iso), 0, 0, FLAG_W, FLAG_H); } catch { /* sin imagen queda el paño liso */ } return c; }
  const [a, b, d] = f.colors, W = FLAG_W, H = FLAG_H;
  const rect = (col: string, rx: number, ry: number, w: number, h: number) => { x.fillStyle = col; x.fillRect(rx * W, ry * H, w * W, h * H); };
  const line = (col: string, w: number, ...p: number[]) => { x.strokeStyle = col; x.lineWidth = w * H; x.beginPath(); x.moveTo(p[0]! * W, p[1]! * H); x.lineTo(p[2]! * W, p[3]! * H); x.stroke(); };
  let ex = 0.5, ey = 0.5, size = 0.2;
  switch (f.layout) {
    case 'horizontal3': rect(a, 0, 0, 1, 1 / 3); rect(b, 0, 1 / 3, 1, 1 / 3); rect(d, 0, 2 / 3, 1, 1 / 3); size = 0.14; break;
    case 'vertical3': rect(a, 0, 0, 1 / 3, 1); rect(b, 1 / 3, 0, 1 / 3, 1); rect(d, 2 / 3, 0, 1 / 3, 1); size = 0.17; break;
    case 'horizontal2': rect(a, 0, 0, 1, 0.5); rect(b, 0, 0.5, 1, 0.5); break;
    case 'vertical2': rect(a, 0, 0, 0.5, 1); rect(b, 0.5, 0, 0.5, 1); break;
    case 'spanish': rect(a, 0, 0, 1, 0.25); rect(b, 0, 0.25, 1, 0.5); rect(d, 0, 0.75, 1, 0.25); ex = 0.36; size = 0.19; break;
    case 'nordic': rect(a, 0, 0, 1, 1); rect(b, 0.27, 0, 0.18, 1); rect(b, 0, 0.38, 1, 0.24); rect(d, 0.315, 0, 0.09, 1); rect(d, 0, 0.44, 1, 0.12); ex = 0.72; ey = 0.19; size = 0.12; break;
    case 'cross': rect(a, 0, 0, 1, 1); rect(b, 0.41, 0, 0.18, 1); rect(b, 0, 0.38, 1, 0.24); rect(d, 0.455, 0, 0.09, 1); rect(d, 0, 0.44, 1, 0.12); break;
    case 'saltire': rect(a, 0, 0, 1, 1); line(b, 0.22, 0, 0, 1, 1); line(b, 0.22, 0, 1, 1, 0); line(d, 0.1, 0, 0, 1, 1); line(d, 0.1, 0, 1, 1, 0); break;
    case 'triangle': rect(b, 0, 0, 1, 0.5); rect(d, 0, 0.5, 1, 0.5); x.fillStyle = a; x.beginPath(); x.moveTo(0, 0); x.lineTo(0.45 * W, 0.5 * H); x.lineTo(0, H); x.fill(); ex = 0.15; size = 0.12; break;
    case 'canton': for (let i = 0; i < 13; i++) rect(i % 2 ? b : a, 0, i / 13, 1, 1 / 13 + 0.002); rect(d, 0, 0, 0.42, 7 / 13); ex = 0.21; ey = 3.5 / 13; size = 0.18; break;
    case 'diagonal': rect(a, 0, 0, 1, 1); x.fillStyle = d; x.beginPath(); x.moveTo(W, 0); x.lineTo(W, H); x.lineTo(0, H); x.fill(); line(b, 0.2, -0.05, 1.05, 1.05, -0.05); break;
    case 'plain': rect(a, 0, 0, 1, 1); break;
  }
  emblem(x, f.emblem, f.emblemColor, ex * W, ey * H, size * H);
  return c;
}

function star(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, points = 5, inner = 0.382, turn = -Math.PI / 2): void {
  x.beginPath();
  for (let i = 0; i < points * 2; i++) { const a = turn + (i * Math.PI) / points, q = i % 2 ? r * inner : r; x.lineTo(cx + q * Math.cos(a), cy + q * Math.sin(a)); }
  x.closePath(); x.fill();
}
function emblem(x: CanvasRenderingContext2D, e: FlagEmblem, color: string, cx: number, cy: number, r: number): void {
  x.fillStyle = color;
  if (e === 'star') star(x, cx, cy, r);
  else if (e === 'disc') { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); }
  else if (e === 'sun') { star(x, cx, cy, r, 16, 0.66); x.beginPath(); x.arc(cx, cy, r * 0.55, 0, 7); x.fill(); }
  else if (e === 'diamond') { x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r * 1.4, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r * 1.4, cy); x.fill(); }
  else if (e === 'ring') for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; star(x, cx + r * Math.sin(a), cy - r * Math.cos(a), r * 0.2); }
  else if (e === 'crescent') {
    // Dos arcos: así el hueco queda transparente y no hay que conocer el fondo
    const d = r * 0.35, q = r * 0.8, t = Math.acos((d * d + r * r - q * q) / (2 * d * r)), u = Math.acos((d * d + q * q - r * r) / (2 * d * q));
    x.beginPath(); x.arc(cx - d, cy, r, t, -t); x.arc(cx, cy, q, Math.PI + u, Math.PI - u, true); x.closePath(); x.fill();
    star(x, cx + r * 0.62, cy, r * 0.42, 5, 0.382, Math.PI);
  }
}
