import {
  WONDERS, supplyOf, rankOf, add, scale, stationPoint, BODIES, distanceKm, hasView, length, orbitOf, RULES, routePosition, satelliteGroundPoint, STRAITS, sub, unitType, type Celestial, type LatLon, type Slot, type UnitKind, type UnitView, type Vec3, type View, beastAt, offset } from '@worldwar/sim';
import { prefs } from './prefs.ts';
import { app, colorOf, flags, nation } from './app.ts';
import type { OrbitCamera, ScreenPoint } from './camera.ts';
import { unitName } from './ui.ts';

const AIR = 11_000;
const BODY_NAMES: Record<string, string> = { earth: 'Tierra', ...Object.fromEntries(Object.entries(BODIES).filter(([id]) => hasView(id)).map(([id, b]) => [id, b.name])) };
/** Cuerpos menores: se dibujan más tenues y solo se rotulan de cerca. */
const minor = (id: string) => BODIES[id]?.kind === 'asteroid' || BODIES[id]?.kind === 'dwarf';
const plane = 'M0-10 1.6-4 9 2v2L1.6 1.5 1.2 6 4 8v1.5L0 8.6-4 9.5V8l2.8-2-.4-4.5L-9 4V2l7.4-6z';
/** Siluetas con el morro hacia arriba; giran con el rumbo. */
const SHAPES: Partial<Record<UnitKind, Path2D>> = {
  fighter: new Path2D(plane),
  bomber: new Path2D('M0-7 11 6 6.5 5 3.5 7.5 0 5.5-3.5 7.5-6.5 5-11 6z'),
  airlift: new Path2D('M0-10q2 1 2 5l9 4v2.5L2 0l-.6 6L5 8.5V10L0 9l-5 1V8.5L-1.4 6-2 0l-9 1.5V-1l9-4q0-4 2-5z'),
  destroyer: new Path2D('M0-11Q4-5 3.5 9h-7Q-4-5 0-11z'),
  sealift: new Path2D('M0-10 5-6V9H-5V-6z'),
  submarine: new Path2D('M0-11q3 2 3 8v7q0 4-3 6-3-2-3-6v-7q0-6 3-8z'),
  carrier: new Path2D('M-1-12 5-9V10H-5V-6z'),
};
const HEADING = new Set<UnitKind>(Object.keys(SHAPES) as UnitKind[]);

type Hit = ScreenPoint & { units: UnitView[] };

/** Símbolos en pantalla sobre el mundo 3D: a escala real, un avión sería invisible. */
/** Cometa visto de lado con el Sol a la izquierda: cabellera, cola de gas recta y azul, y cola de polvo ancha y curvada. */
function cometSprite(): HTMLCanvasElement {
  const w = 720, h = 360, c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i - w * 0.1) / (w * 0.9), y = (j - h / 2) / (w * 0.9), r = Math.hypot(x, y), t = Math.max(0, x), edge = Math.max(0, 1 - t) ** 1.5 * Math.min(1, Math.max(0, (x + 0.02) / 0.05));
    const coma = 0.9 * Math.exp(-((r / 0.011) ** 2)) + 0.5 * Math.exp(-r / 0.022), ray = 1 + 0.35 * Math.sin(y / (0.004 + t * 0.014)) * Math.sin(y / (0.009 + t * 0.03) + 2);
    const gas = 0.6 * edge * Math.exp(-((y / (0.008 + t * 0.026)) ** 2)) * ray, dust = 0.42 * edge * Math.exp(-t * 1.6) * Math.exp(-(((y - 0.14 * t * t - 0.02 * t) / (0.011 + t * 0.085)) ** 2));
    const k = (j * w + i) * 4, a = Math.min(1, coma + gas + dust), mix = (n: number) => (coma * [205, 245, 232][n]! + gas * [120, 175, 255][n]! + dust * [255, 232, 196][n]!) / (coma + gas + dust + 1e-9);
    img.data[k] = mix(0); img.data[k + 1] = mix(1); img.data[k + 2] = mix(2); img.data[k + 3] = a * 255;
  }
  ctx.putImageData(img, 0, 0); return c;
}

export class Overlay {
  private readonly ctx: CanvasRenderingContext2D;
  private hits: Hit[] = [];
  box: { x0: number; y0: number; x1: number; y1: number } | null = null;
  hover: ScreenPoint | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly cam: OrbitCamera) { this.ctx = canvas.getContext('2d')!; }

  begin(): CanvasRenderingContext2D {
    const { canvas, ctx } = this, dpr = devicePixelRatio, w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    ctx.font = '12px system-ui, sans-serif'; ctx.lineJoin = 'round'; ctx.textAlign = 'left'; this.taken.length = 0;
    return ctx;
  }

  at(p: ScreenPoint): UnitView[] {
    let best: Hit | null = null, d = 17;
    for (const h of this.hits) { const k = Math.hypot(h.x - p.x, h.y - p.y); if (k < d) { d = k; best = h; } }
    return best?.units ?? [];
  }
  inBox(): UnitView[] {
    const b = this.box;
    if (!b) return [];
    const [x0, x1] = [Math.min(b.x0, b.x1), Math.max(b.x0, b.x1)], [y0, y1] = [Math.min(b.y0, b.y1), Math.max(b.y0, b.y1)];
    return this.hits.filter(h => h.x >= x0 && h.x <= x1 && h.y >= y0 && h.y <= y1).flatMap(h => h.units);
  }

  private orbits(sky: Celestial, now: number): void {
    const { ctx } = this;
    ctx.lineWidth = 1;
    for (const id of Object.keys(sky.bodies)) {
      if (id === 'moon' || BODIES[id]?.parent) continue;
      ctx.strokeStyle = minor(id) ? 'rgb(200 170 130 / 18%)' : 'rgb(150 180 220 / 35%)';
      ctx.beginPath(); let pen = false;
      for (const w of orbitOf(id, sky, now)) { const p = this.cam.hidden(w) ? null : this.cam.project(w); if (p) pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); pen = p !== null; }
      ctx.stroke();
    }
  }

  /** Órbitas de las lunas del planeta que se está viendo. */
  private moons(sky: Celestial): void {
    const { ctx, cam } = this, centre = BODIES[cam.focus]?.parent ?? cam.focus;
    for (const [id, b] of Object.entries(BODIES)) {
      if (b.parent !== centre) continue;
      const p = sky.bodies[centre]!.pos, m = sky.bodies[id]!, r = b.orbit![0] * 1000, { z } = m.basis, x = scale(sub(m.pos, p), 1 / r);
      if (cam.distance(p) < r * 0.02 || cam.distance(p) > r * 60) continue;
      ctx.beginPath(); ctx.strokeStyle = 'rgb(150 180 220 / 30%)'; ctx.lineWidth = 1; let pen = false;
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * Math.PI * 2, w = add(p, add(scale(x, r * Math.cos(a)), scale(z, r * Math.sin(a)))), q = cam.hidden(w) ? null : cam.project(w);
        if (q) pen ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); pen = q !== null;
      }
      ctx.stroke();
    }
  }

  private earth(p: LatLon, altitude = 0): ScreenPoint | null {
    const w = this.cam.surface('earth', p, altitude);
    return this.cam.hidden(w) ? null : this.cam.project(w);
  }

  draw(sky: Celestial, v: View | null, now: number): void {
    const ctx = this.begin(), { cam } = this;
    this.hits = [];
    const small = new Set<string>();
    for (const [id, b] of Object.entries(sky.bodies)) if (this.body(id, b.pos, b.radius, v)) small.add(id);
    const far = length(cam.position);
    if (cam.focus !== 'earth') this.moons(sky);
    if (far > 1.5e11) this.orbits(sky, now);
    if (far > 1.5e9) { const p = cam.project(sky.sun); if (p) this.label('Sol', p.x + 12, p.y + 4); }
    this.tail(sky);
    if (!v || v.phase === 'lobby') return;
    this.space(v, now, small);
    if (small.has('earth')) return;
    const close = cam.focus === 'earth' ? cam.altitude : Infinity;

    for (const s of v.scans) this.circle(s, s.km, 'rgb(150 220 255 / 70%)');
    const closed = new Set([...v.blockades.mine, ...v.blockades.theirs]), ships = [...app.selected].some(id => { const u = v.units[id]; return u && unitType(u.kind).domain === 'sea'; });
    for (const [id, s] of Object.entries(STRAITS)) if (closed.has(id) || ships) {
      const p = this.earth(s);
      if (!p) continue;
      const by = v.blockades.mine.includes(id) ? v.me.color : v.blockades.theirs.includes(id) ? v.rival!.color : 'rgb(220 230 245 / 60%)';
      if (closed.has(id)) this.circle(s, RULES.blockadeKm, by);
      ctx.strokeStyle = by; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x - 5, p.y - 5); ctx.lineTo(p.x + 5, p.y + 5); ctx.moveTo(p.x + 5, p.y - 5); ctx.lineTo(p.x - 5, p.y + 5); ctx.stroke();
      if (close < 9e6) this.label(closed.has(id) ? `${s.name}, bloqueado` : s.name, p.x + 9, p.y + 4);
    }

    this.capitals(v, close);
    this.units(v, now, close);
    for (const [id, k] of Object.entries(v.planet.plague?.sick ?? {})) { const p = this.earth(nation[id]!.capital); if (p) { const r = 8 + k * 16, g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r); g.addColorStop(0, 'rgb(190 90 255 / 75%)'); g.addColorStop(1, 'rgb(190 90 255 / 0%)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill(); } }
    if (v.planet.feud) { const a = this.earth(nation[v.planet.feud.a]!.capital), b = this.earth(nation[v.planet.feud.b]!.capital); if (a && b) { ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]); this.label('Guerra entre vecinos', (a.x + b.x) / 2 + 8, (a.y + b.y) / 2); } }
    if (v.planet.games) { const p = this.earth(nation[v.planet.games.host]!.capital); if (p) { ctx.lineWidth = 2; ['#3b8fe0', '#f2c230', '#e9edf3', '#35b56a', '#e5484d'].forEach((c, i) => { ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(p.x - 16 + i * 8, p.y - 16 + (i % 2) * 5, 5, 0, 7); ctx.stroke(); }); } }
    if (v.arena.eye) { const e = v.arena.eye; ctx.strokeStyle = '#ff6a4a'; ctx.lineWidth = 2.5; ctx.setLineDash([12, 6]); ctx.beginPath(); let pen = false; for (let i = 0; i <= 120; i++) { const p = this.earth(offset(e, e.radius, (i / 60) * Math.PI), 20_000); if (p) pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); pen = !!p; } ctx.stroke(); ctx.setLineDash([]); const c = this.earth(e); if (c) { ctx.beginPath(); ctx.arc(c.x, c.y, 7, 0, 7); ctx.stroke(); } }
    // Al analizar, las últimas decisiones con lugar, de la más nueva a la más vieja
    if (app.panel === 'mind') [...new Map(app.session!.decisions.filter(d => d.place && !d.error).slice(-10).map(d => [`${d.place!.lat},${d.place!.lon}`, d])).values()].reverse().forEach((d, i) => { const p = this.earth(d.place!); if (!p) return; ctx.globalAlpha = 1 - i * 0.1; ctx.strokeStyle = colorOf(v, d.slot); ctx.lineWidth = i ? 2 : 3.5; ctx.beginPath(); ctx.arc(p.x, p.y, 15, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; this.label(d.text, p.x, p.y + 30); });
    if (v.defector) { const p = this.earth(nation[v.defector.country]!.capital); if (p) { ctx.strokeStyle = '#7fe3ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 10 + 4 * Math.sin(performance.now() / 300), 0, 7); ctx.stroke(); this.label(`Desertor: ${v.defector.name}`, p.x + 16, p.y - 8); } }
    for (const e of v.me.network?.embassies ?? []) { const p = this.earth(nation[e]!.capital); if (p) { ctx.fillStyle = v.me.color; ctx.fillRect(p.x - 5, p.y - 14, 10, 8); ctx.beginPath(); ctx.moveTo(p.x - 7, p.y - 14); ctx.lineTo(p.x, p.y - 20); ctx.lineTo(p.x + 7, p.y - 14); ctx.fill(); } }
    for (const k of v.bourse.contracts) { const p = this.earth(nation[k.country]!.capital); if (p) { ctx.fillStyle = '#ffd75e'; ctx.fillRect(p.x + 6, p.y - 18, 9, 11); ctx.fillStyle = '#3a3320'; for (let i = 0; i < 3; i++) ctx.fillRect(p.x + 8, p.y - 15 + i * 3, 5, 1); } }
    for (const b of v.field.battles) { const p = this.earth(b); if (!p) continue; ctx.strokeStyle = colorOf(v, b.winner); ctx.lineWidth = 2.5; for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(p.x - 7 * k, p.y - 7); ctx.lineTo(p.x + 7 * k, p.y + 7); ctx.moveTo(p.x + 2 * k, p.y + 7); ctx.lineTo(p.x + 7 * k, p.y + 2); ctx.stroke(); } if (close < 5e6) this.label(b.name, p.x + 11, p.y + 4); }
    for (const f of v.fronts) { this.front(f); this.lightning(f); }
    for (const c of Object.values(v.convoys)) {
      const p = this.earth(routePosition(c.route, now));
      if (!p) continue;
      const next = this.earth(routePosition(c.route, now + 1_800_000)) ?? p, a = Math.atan2(next.y - p.y, next.x - p.x);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a); ctx.fillStyle = '#e8eef7'; ctx.strokeStyle = colorOf(v, c.owner); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-7, -3); ctx.lineTo(4, -3); ctx.lineTo(8, 0); ctx.lineTo(4, 3); ctx.lineTo(-7, 3); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      if (this.hover && Math.hypot(this.hover.x - p.x, this.hover.y - p.y) < 14) this.label(`Mercante a ${nation[c.to]!.name}`, p.x + 12, p.y + 4);
    }
    for (const [id, w] of Object.entries(v.wonders)) if (w.owner !== -1 && w.country) {
      const p = this.earth(nation[w.country]!.capital); if (!p) continue;
      ctx.fillStyle = colorOf(v, w.owner); ctx.strokeStyle = '#05080d'; ctx.lineWidth = 1.5; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 4 : 9; ctx.lineTo(p.x - 20 + r * Math.cos(a), p.y + 16 + r * Math.sin(a)); } ctx.closePath(); ctx.fill(); ctx.stroke();
      if (close < 9e6) this.label(WONDERS[id]!.name, p.x - 8, p.y + 20);
    }
    for (const c of v.craters) this.scorch(c, now);
    for (const p of v.pings) {
      const at = this.earth(p), age = (now - p.at) / 3.6e6;
      if (!at || age > 1.5) continue;
      const k = (performance.now() / 900) % 1; ctx.strokeStyle = colorOf(v, p.from); ctx.lineWidth = 3; ctx.globalAlpha = 1 - k; ctx.beginPath(); ctx.arc(at.x, at.y, 6 + k * 34, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    }
    for (const [id, k] of Object.entries(v.perils.seed)) { const p = this.earth(nation[id]!.capital); if (p) { const r = 6 + k * 16; ctx.strokeStyle = '#a6ff5c'; ctx.lineWidth = 2; for (let i = 0; i < 7; i++) { const a = i * 0.9 + id.charCodeAt(0), b = a + 0.9; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(p.x + Math.cos(a) * r * 0.8, p.y + Math.sin(a) * r * 0.8, p.x + Math.cos(b) * r, p.y + Math.sin(b) * r); ctx.stroke(); } this.label('Semilla', p.x + r + 4, p.y - 6); } }
    if (v.perils.beast) this.beast(beastAt(v.perils.beast, now), v.perils.beast.hp / v.perils.beast.maxHp);
    for (const t of v.threats) this.threat(v, t, now);
    for (const m of Object.values(v.missiles)) this.missile(m, now, colorOf(v, m.owner));
    if (this.box) {
      const b = this.box;
      ctx.fillStyle = 'rgb(125 180 255 / 15%)'; ctx.strokeStyle = '#7db4ff'; ctx.lineWidth = 1;
      ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    }
  }

  private capitals(v: View, close: number): void {
    const { ctx } = this, used: ScreenPoint[] = [];
    const flagged = Object.entries(v.countries).filter(([, c]) => c.owner !== -1).sort(([a], [b]) => Number(b === v.me.home || b === v.rival?.home) - Number(a === v.me.home || a === v.rival?.home));
    for (const [id, c] of flagged) {
      const home = id === v.me.home || id === v.rival?.home, p = this.earth(nation[id]!.capital);
      if (!p || used.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 34)) continue;
      used.push(p);
      const size = (home ? 1.5 : 0.85) * Math.max(30, Math.min(64, 2.4e8 / close));
      const f = flags.frame(c.owner === v.you ? v.me.flag : v.rival!.flag);
      ctx.drawImage(f, p.x - size * 0.0425, p.y - size * 0.875, size, size * 0.875);
    }
    if (close < 7e6) for (const n of Object.values(nation)) {
      if (close > 3e6 && n.area < 250_000 && v.countries[n.id]!.owner === -1) continue;
      const p = this.earth(n.capital);
      if (!p) continue;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#05080d'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, 7); ctx.fill(); ctx.stroke();
      this.label(close < 2.5e6 ? n.capital.name : n.name, p.x - ctx.measureText(close < 2.5e6 ? n.capital.name : n.name).width / 2, p.y + 27, 'rgb(225 233 245 / 85%)');
    }
    for (const [id, c] of Object.entries(v.countries)) if (c.occupation) {
      const p = this.earth(nation[id]!.capital);
      if (!p) continue;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgb(0 0 0 / 60%)'; ctx.beginPath(); ctx.arc(p.x, p.y, 24, 0, 7); ctx.stroke();
      ctx.strokeStyle = colorOf(v, c.occupation.by); ctx.beginPath(); ctx.arc(p.x, p.y, 24, -Math.PI / 2, -Math.PI / 2 + c.occupation.progress * Math.PI * 2); ctx.stroke();
    }
  }

  private units(v: View, now: number, close: number): void {
    const { ctx } = this, groups: Hit[] = [];
    for (const u of Object.values(v.units)) {
      if (u.carrier) continue;
      const pos = u.route ? routePosition(u.route, now) : u.pos, p = this.earth(pos, unitType(u.kind).domain === 'air' ? AIR : 0);
      if (u.route && u.owner === v.you) this.route(u, now, app.selected.has(u.id), v.me.color);
      if (!p) continue;
      const g = groups.find(h => h.units[0]!.owner === u.owner && Math.hypot(h.x - p.x, h.y - p.y) < 20);
      if (g) g.units.push(u); else groups.push({ ...p, units: [u] });
    }
    this.hits = groups;
    for (const g of groups) {
      const u = g.units.find(x => app.selected.has(x.id)) ?? g.units[0]!, color = colorOf(v, u.owner), chosen = g.units.some(x => app.selected.has(x.id)), total = g.units.reduce((t, x) => t + x.size, 0);
      if (chosen) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(g.x, g.y, 18, 0, 7); ctx.stroke(); }
      if (g.units.some(x => x.fightingUntil > now)) {
        const pulse = 20 + 4 * Math.sin(performance.now() / 90);
        ctx.strokeStyle = '#ffb35c'; ctx.lineWidth = 2; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.arc(g.x, g.y, pulse, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      }
      this.symbol(u, g, color, now);
      if (g.units.some(u => v.me.generals.some(x => x.unit === u.id))) { ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 2; ctx.strokeRect(g.x - 14, g.y - 11, 28, 22); }
      if (g.units.some(x => (x.flankedUntil ?? 0) > now)) { ctx.strokeStyle = '#ff5a3c'; ctx.lineWidth = 3; for (const a of [0, Math.PI]) { ctx.beginPath(); ctx.arc(g.x, g.y, 24, a - 0.6, a + 0.6); ctx.stroke(); } }
      const hungry = Math.min(...g.units.map(supplyOf)); if (hungry < 50) { ctx.fillStyle = 'rgb(0 0 0 / 65%)'; ctx.fillRect(g.x - 13, g.y - 17, 26, 4); ctx.fillStyle = hungry < 30 ? '#ff5a3c' : '#ffb02e'; ctx.fillRect(g.x - 12, g.y - 16, (24 * hungry) / 100, 2); }
      const rank = Math.max(...g.units.map(rankOf)); if (rank) { ctx.fillStyle = '#ffd34d'; for (let i = 0; i < rank; i++) { const x = g.x - 11 + i * 6, y = g.y + 15; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 5, y); ctx.lineTo(x + 2.5, y - 5); ctx.fill(); } }
      if (total > 1) { ctx.font = '600 11px system-ui, sans-serif'; this.label(String(total), g.x + 11, g.y - 8); ctx.font = '12px system-ui, sans-serif'; }
      const hovering = this.hover && Math.hypot(this.hover.x - g.x, this.hover.y - g.y) < 17;
      if (hovering || (chosen && close < 9e6)) this.label(g.units.length > 1 && !chosen ? g.units.map(x => unitName(v, x)).slice(0, 4).join(', ') : unitName(v, u), g.x + 16, g.y + 5);
    }
  }

  private symbol(u: UnitView, p: ScreenPoint, color: string, now: number): void {
    const { ctx } = this, shape = SHAPES[u.kind];
    ctx.save(); ctx.translate(p.x, p.y); ctx.fillStyle = color; ctx.strokeStyle = '#05080d'; ctx.lineWidth = 1.5;
    if (shape && HEADING.has(u.kind)) {
      const next = u.route && this.earth(routePosition(u.route, now + 900_000), unitType(u.kind).domain === 'air' ? AIR : 0);
      if (next && Math.hypot(next.x - p.x, next.y - p.y) > 0.05) ctx.rotate(Math.atan2(next.y - p.y, next.x - p.x) + Math.PI / 2);
      ctx.fill(shape); ctx.stroke(shape);
    } else if (unitType(u.kind).domain === 'land') {
      // Símbolos militares normalizados: aspa para infantería, óvalo para blindados, cúpula para antiaérea
      ctx.beginPath(); ctx.rect(-11, -7.5, 22, 15); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1.6; ctx.beginPath();
      if (u.kind === 'infantry') { ctx.moveTo(-11, -7.5); ctx.lineTo(11, 7.5); ctx.moveTo(11, -7.5); ctx.lineTo(-11, 7.5); }
      else if (u.kind === 'decoy') { ctx.setLineDash([2, 2]); ctx.ellipse(0, 0, 7, 3.8, 0, 0, 7); }
      else if (u.kind === 'armor') ctx.ellipse(0, 0, 7, 3.8, 0, 0, 7);
      else ctx.arc(0, 7.5, 8, Math.PI, 0);
      ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.quadraticCurveTo(4, -6, 4, 5); ctx.lineTo(7, 10); ctx.lineTo(-7, 10); ctx.lineTo(-4, 5); ctx.quadraticCurveTo(-4, -6, 0, -11); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  private route(u: UnitView, now: number, strong: boolean, color: string): void {
    const { ctx } = this, end = u.route!.times.at(-1)!, n = 60, alt = unitType(u.kind).domain === 'air' ? AIR : 0;
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= n; i++) {
      const p = this.earth(routePosition(u.route!, now + ((end - now) * i) / n), alt);
      if (p) pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      pen = p !== null;
    }
    ctx.globalAlpha = strong ? 1 : 0.4; ctx.strokeStyle = color; ctx.lineWidth = strong ? 2 : 1.5; ctx.setLineDash([6, 5]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }

  private missile(m: View['missiles'][string], now: number, color: string): void {
    const { ctx } = this, t = Math.min(1, (now - m.departAt) / (m.arriveAt - m.departAt)), km = distanceKm(m.from, m.to), route = { points: [m.from, m.to], times: [0, 1] };
    // Trayectoria balística: el punto más alto crece con la distancia
    const at = (k: number) => this.earth(routePosition(route, k), Math.sin(Math.PI * k) * Math.min(1.2e6, km * 220));
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= 40; i++) { const p = at((t * i) / 40); if (p) pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); pen = p !== null; }
    ctx.stroke();
    const head = at(t);
    if (head) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(head.x, head.y, 4, 0, 7); ctx.fill(); }
    const target = this.earth(m.to);
    if (target) { ctx.strokeStyle = '#ff5a4d'; ctx.beginPath(); ctx.arc(target.x, target.y, 10, 0, 7); ctx.moveTo(target.x - 15, target.y); ctx.lineTo(target.x + 15, target.y); ctx.moveTo(target.x, target.y - 15); ctx.lineTo(target.x, target.y + 15); ctx.stroke(); }
  }

  /** Borrasca: brazos en espiral que giran según el hemisferio. */
  private front(f: View['fronts'][number]): void {
    const { ctx } = this, turn = (performance.now() / 9000) * (f.lat > 0 ? -1 : 1), deg = f.km / 111.2, cos = Math.max(0.2, Math.cos((f.lat * Math.PI) / 180));
    ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgb(225 238 255 / 38%)';
    for (let arm = 0; arm < 4; arm++) {
      ctx.beginPath(); let pen = false;
      for (let i = 2; i <= 22; i++) {
        const k = i / 22, a = turn * 2 + (arm * Math.PI) / 2 + k * 3.4 * (f.lat > 0 ? 1 : -1), p = this.earth({ lat: f.lat + deg * k * Math.sin(a), lon: f.lon + (deg * k * Math.cos(a)) / cos }, 9000);
        if (p) pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); pen = p !== null;
      }
      ctx.stroke();
    }
    this.circle(f, f.km, 'rgb(225 238 255 / 22%)');
  }

  /** Rayos dentro de una borrasca. Cada uno dura un instante; con «Menos movimiento» no hay destellos. */
  private lightning(f: View['fronts'][number]): void {
    if (prefs.still || this.cam.altitude > 2e7) return;
    const { ctx } = this, t = performance.now(), deg = f.km / 111.2, rnd = (n: number) => { const x = Math.sin(n * 127.1 + f.km) * 43758.5453; return x - Math.floor(x); };
    for (let i = 0; i < 3; i++) {
      const beat = Math.floor(t / 1700 + i * 0.37), age = (t / 1700 + i * 0.37) % 1; if (rnd(beat * 7 + i) > 0.55 || age > 0.16) continue;
      const a = rnd(beat + i * 31) * 6.283, d = Math.sqrt(rnd(beat * 3 + i * 17)) * deg * 0.8, p = this.earth({ lat: Math.max(-89, Math.min(89, f.lat + d * Math.sin(a))), lon: f.lon + (d * Math.cos(a)) / Math.max(0.2, Math.cos((f.lat * Math.PI) / 180)) }, 9000); if (!p) continue;
      const r = Math.min(70, 9e7 / this.cam.altitude + 8), k = 1 - age / 0.16, g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, `rgb(235 240 255 / ${75 * k}%)`); g.addColorStop(0.3, `rgb(150 175 255 / ${35 * k}%)`); g.addColorStop(1, 'rgb(120 150 255 / 0%)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2); ctx.restore();
    }
  }

  /** Zona arrasada: se apaga a medida que pasan los días. */
  private scorch(c: View['craters'][number], now: number): void {
    const { ctx } = this, age = (now - c.at) / 3.6e6, glow = Math.max(0, 1 - age / 96);
    for (const k of [1, 0.66, 0.33]) this.circle(c, c.km * k, `rgb(255 ${Math.round(70 + 70 * k)} 40 / ${Math.round(glow * 70)}%)`);
    if (c.nuclear) { const p = this.earth(c), k = Math.min(1, age / 0.4), r = 12 + 26 * k; if (p && age < 6) { const a = Math.max(0, 1 - age / 6), g = ctx.createRadialGradient(p.x, p.y - r, 1, p.x, p.y - r, r * 1.6); g.addColorStop(0, `rgb(255 250 220 / ${a * 100}%)`); g.addColorStop(0.4, `rgb(255 150 50 / ${a * 80}%)`); g.addColorStop(1, 'rgb(80 40 20 / 0%)'); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p.x, p.y - r, r * 1.5, r, 0, 0, 7); ctx.rect(p.x - r * 0.22, p.y - r, r * 0.44, r); ctx.fill(); } }
    if (age < 1.5) this.circle(c, c.km * (1 + age * 4), `rgb(255 240 210 / ${Math.round((1 - age / 1.5) * 90)}%)`);
  }

  /** El leviatán: lomos que asoman y se hunden. */
  private beast(at: LatLon, life: number): void {
    const p = this.earth(at), { ctx } = this; if (!p) return;
    const t = performance.now() / 500; ctx.save(); ctx.strokeStyle = '#7fe3ff'; ctx.fillStyle = '#0b2b3c'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) { const h = Math.max(2, (16 - i * 3) * (0.65 + 0.35 * Math.sin(t - i * 0.9))), x = p.x - i * 17; ctx.beginPath(); ctx.ellipse(x, p.y, 9 - i, h, 0, Math.PI, 0); ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(p.x + 3, p.y - 7, 2, 0, 7); ctx.fillStyle = '#ffd24a'; ctx.fill(); ctx.restore(); this.label(`Leviatán, ${Math.ceil(life * 100)} %`, p.x + 16, p.y + 4);
  }

  private threat(v: View, t: View['threats'][number], now: number): void {
    const { ctx, cam } = this;
    if (t.kind !== 'asteroid') {
      const p = this.earth(t, 60_000), r = t.kind === 'mothership' ? 20 : 10;
      if (!p) return;
      const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r * 2.2); g.addColorStop(0, 'rgb(150 255 190 / 75%)'); g.addColorStop(1, 'rgb(80 255 160 / 0%)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.2, 0, 7); ctx.fill();
      ctx.fillStyle = '#0c1a14'; ctx.strokeStyle = '#8dffc0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.42, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(p.x, p.y - r * 0.2, r * 0.45, r * 0.4, 0, Math.PI, 0); ctx.stroke();
      this.label(`${t.name}, ${Math.ceil((t.hp / t.maxHp) * 100)} %`, p.x + r + 6, p.y + 4);
      return;
    }
    const left = Math.max(0, (t.at - now) / 3.6e6), km = 200 + t.size * 260;
    this.circle(t, km, '#ff5a4d'); this.circle(t, km * 0.97, 'rgb(255 90 77 / 40%)');
    // Viene en línea recta a 60.000 km/h desde encima del punto de impacto
    const w = cam.surface('earth', { lat: t.lat * 0.6 + 12, lon: t.lon + 25 }, left * 6e7 * 0.25 + 1), p = cam.hidden(w) ? null : cam.project(w), to = this.earth(t);
    if (to) { const s = 9 + 3 * Math.sin(performance.now() / 180); ctx.strokeStyle = '#ff5a4d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(to.x, to.y, s, 0, 7); ctx.stroke(); this.label(`${t.name}, impacto en ${Math.floor(left)} h ${Math.floor((left % 1) * 60)} min`, to.x + 16, to.y + 4); }
    if (p && to) { ctx.strokeStyle = 'rgb(255 150 90 / 55%)'; ctx.setLineDash([4, 6]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(to.x, to.y); ctx.stroke(); ctx.setLineDash([]); }
    if (p) { const r = 4 + t.size * 1.5; ctx.fillStyle = '#8d7a68'; ctx.strokeStyle = '#ffb27a'; ctx.lineWidth = 1.5; ctx.beginPath(); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + now / 4e7, q = r * (0.8 + 0.35 * Math.abs(Math.sin(i * 2.7))); i ? ctx.lineTo(p.x + q * Math.cos(a), p.y + q * Math.sin(a)) : ctx.moveTo(p.x + q * Math.cos(a), p.y + q * Math.sin(a)); } ctx.closePath(); ctx.fill(); ctx.stroke(); }
    for (const x of t.incoming) if (p) { const home = nation[x.owner === v.you ? v.me.home : v.rival!.home]!.capital, a = this.earth(home); if (a) { ctx.strokeStyle = colorOf(v, x.owner); ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.globalAlpha = 1; } }
  }

  private circle(c: LatLon, km: number, color: string): void {
    const { ctx } = this, r = km / 111.2, cos = Math.max(0.15, Math.cos((c.lat * Math.PI) / 180));
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2, p = this.earth({ lat: Math.max(-89, Math.min(89, c.lat + r * Math.sin(a))), lon: c.lon + (r * Math.cos(a)) / cos });
      if (p) pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      pen = p !== null;
    }
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke();
  }

  private space(v: View, now: number, small: Set<string>): void {
    const { ctx, cam } = this;
    if (!small.has('earth')) for (const s of Object.values(v.satellites)) {
      const w = cam.surface('earth', satelliteGroundPoint(s, now), 600_000), p = cam.hidden(w) ? null : cam.project(w);
      if (!p) continue;
      ctx.fillStyle = colorOf(v, s.owner); ctx.strokeStyle = '#05080d'; ctx.lineWidth = 1;
      for (const [x, y, w2, h] of [[-3, -3, 6, 6], [-11, -2.5, 6, 5], [5, -2.5, 6, 5]] as const) { ctx.fillRect(p.x + x, p.y + y, w2, h); ctx.strokeRect(p.x + x, p.y + y, w2, h); }
    }
    for (const s of Object.values(v.sites)) {
      if (s.body === 'orbit' && !small.has('earth')) {
        const w = cam.surface('earth', stationPoint(s.foundedAt, now, s.lon), 420_000), p = cam.hidden(w) ? null : cam.project(w);
        if (p) {
          ctx.fillStyle = colorOf(v, s.owner); ctx.strokeStyle = '#05080d'; ctx.lineWidth = 1;
          for (const [x, y, w2, h] of [[-4, -4, 8, 8], [-16, -1.5, 32, 3], [-18, -8, 6, 16], [-10, -8, 4, 16], [6, -8, 4, 16], [12, -8, 6, 16]] as const) { ctx.fillRect(p.x + x, p.y + y, w2, h); ctx.strokeRect(p.x + x, p.y + y, w2, h); }
          this.label(s.crew ? `${s.name}, ${s.crew} a bordo` : s.name, p.x + 24, p.y + 4);
        }
      }
      if (small.has(s.body) || !BODY_NAMES[s.body]) continue;
      const w = cam.surface(s.body, s), centre = cam.surface(s.body, s, -1e3);
      // Oculta si mira hacia el otro lado del cuerpo
      const facing = length(sub(w, cam.position)) < length(sub(centre, cam.position)), p = facing && !cam.hidden(w) ? cam.project(w) : null;
      if (!p) continue;
      const f = flags.frame(s.owner === v.you ? v.me.flag : v.rival!.flag);
      ctx.drawImage(f, p.x - 2, p.y - 44, 50, 44);
      this.label(s.name, p.x + 6, p.y + 14);
    }
    for (const m of Object.values(v.missions)) {
      if (!BODY_NAMES[m.body] || (m.body === 'moon' && length(cam.position) > 1.5e11)) continue;
      if (m.kind === 'mine' && now > (m.departAt + m.arriveAt) / 2) { this.returning(m, now, colorOf(v, m.owner)); continue; }
      const a = cam.surface('earth', m.from), b = cam.surface(m.body, m), t = Math.min(1, ((m.kind === 'mine' ? 2 : 1) * (now - m.departAt)) / (m.arriveAt - m.departAt)), k = t * t * (3 - 2 * t);
      const mix = (q: number): Vec3 => ({ x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q, z: a.z + (b.z - a.z) * q });
      const p = cam.hidden(mix(k)) ? null : cam.project(mix(k)), from = cam.project(a), to = cam.project(b);
      if (from && to) { ctx.strokeStyle = colorOf(v, m.owner); ctx.globalAlpha = 0.5; ctx.lineWidth = 1.5; ctx.setLineDash([3, 6]); ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }
      if (p) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, 7); ctx.fill(); if (!small.has('earth') || !small.has(m.body)) this.label(m.trouble ? 'Cápsula averiada' : m.kind === 'hunt' ? 'Corsario' : `Misión a ${BODY_NAMES[m.body]}`, p.x + 8, p.y + 4); }
    }
  }

  /** Cola del cometa: apunta siempre en dirección contraria al Sol y crece al acercarse a él. */
  private tail(sky: Celestial): void {
    const { ctx, cam } = this, c = sky.bodies.encke!.pos, away = sub(c, sky.sun), d = length(away), p = cam.hidden(c, 'encke') ? null : cam.project(c);
    if (!p || cam.focus !== 'encke' && length(cam.position) < 1e9) return;
    const near = cam.focus === 'encke' ? Math.min(1, cam.altitude / 4e5) : 1, full = Math.min(1, (1.5e11 / d) ** 2), q = cam.project(add(c, scale(away, 3e10 / d)));
    if (!q) return;
    const l = Math.hypot(q.x - p.x, q.y - p.y), size = cam.focus === 'encke' ? 900 : Math.min(300, l) * (0.4 + full) + 30;
    ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.18 + 0.82 * near;
    ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x)); ctx.drawImage((this.comet ??= cometSprite()), -size * 0.12, -size * 0.3, size * 1.2, size * 0.6); ctx.restore();
  }
  private comet: HTMLCanvasElement | null = null;

  /** Nave minera de vuelta con el cargamento. */
  private returning(m: View['missions'][string], now: number, color: string): void {
    const { ctx, cam } = this, a = cam.surface(m.body, m), b = cam.surface('earth', m.from), t = Math.min(1, (2 * (now - m.departAt)) / (m.arriveAt - m.departAt) - 1), k = t * t * (3 - 2 * t);
    const w = add(a, scale(sub(b, a), k)), p = cam.hidden(w) ? null : cam.project(w);
    if (!p) return;
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, 7); ctx.fill(); this.label(`Cargamento de ${BODY_NAMES[m.body]}`, p.x + 8, p.y + 4);
  }

  /** Marca un cuerpo solo cuando se ve demasiado pequeño para encontrarlo; devuelve si es el caso. */
  private body(id: string, center: Vec3, radius: number, v: View | null): boolean {
    const { ctx, cam } = this, distance = length(sub(center, cam.position));
    const pixels = (radius / distance) * (this.canvas.clientHeight / 2 / Math.tan(cam.camera.fov / 2));
    if (pixels > 40) return false;
    // Junto a la Tierra los planetas serían ruido: solo se rotulan al alejarse o si hay algo tuyo allí
    const sites = v ? Object.values(v.sites).filter(s => s.body === id) : [];
    const info = BODIES[id], far = length(cam.position) > 1.5e11;
    if (id !== 'moon' && id !== 'earth' && length(cam.position) < 1.5e9 && !sites.length) return true;
    if (info?.parent) { const home = BODIES[cam.focus]?.parent ?? cam.focus; if (home !== info.parent || distance > info.orbit![0] * 60_000) return true; }
    if (info && minor(id) && far && distance > 6e11 && !sites.length) return true;
    if (pixels < 0.5 && far && cam.focus !== 'earth' && distance < 5e10 && id !== cam.focus && !info?.parent) return true;
    if (id === 'moon' && length(cam.position) > 1.5e11) return true;
    const p = cam.hidden(center, id) ? null : cam.project(center);
    if (!p) return true;
    const r = Math.max(8, pixels + 6);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = sites[0] ? colorOf(v!, sites[0].owner as Slot) : 'rgb(200 215 235 / 55%)'; ctx.lineWidth = 1; ctx.stroke();
    if (far) { this.label(BODY_NAMES[id]!, p.x + r + 6, p.y + 4); return true; }
    const km = distance / 1000;
    this.label(`${BODY_NAMES[id]} · ${km > 1e7 ? `${Math.round(km / 1e6).toLocaleString('es-ES')} millones de km` : `${Math.round(km).toLocaleString('es-ES')} km`}`, p.x + r + 6, p.y + 4);
    return true;
  }

  private readonly taken: { x0: number; x1: number; y: number }[] = [];
  private readonly widths = new Map<string, number>();
  /** Escribe un rótulo; si pisa a otro, lo aparta un par de renglones. */
  label(text: string, x: number, y: number, color = '#e8eef7'): void {
    if (text.length > 3) {
      // El ancho se guarda sin cifras para no volver a medir cada cuenta atrás
      const key = text.replace(/\d/g, '0'); let w = this.widths.get(key);
      if (w === undefined) { if (this.widths.size > 3000) this.widths.clear(); this.widths.set(key, (w = this.ctx.measureText(key).width)); }
      const x0 = this.ctx.textAlign === 'center' ? x - w / 2 : x, free = (at: number) => !this.taken.some(t => Math.abs(t.y - at) < 12 && t.x0 < x0 + w && t.x1 > x0);
      y += [0, 13, -13, 26, -26].find(d => free(y + d)) ?? 0; this.taken.push({ x0, x1: x0 + w, y });
    }
    this.ctx.strokeStyle = 'rgb(0 0 0 / 75%)'; this.ctx.lineWidth = 3; this.ctx.strokeText(text, x, y);
    this.ctx.fillStyle = color; this.ctx.fillText(text, x, y);
  }
}
