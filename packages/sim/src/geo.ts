/**
 * Convenio de ejes (zurdo, como Babylon): X = lat 0/lon 0, Y = polo norte, Z = lat 0/lon 90°E.
 * Todas las distancias en metros y los ángulos públicos en grados.
 */
export type Vec3 = { x: number; y: number; z: number };
export type LatLon = { lat: number; lon: number };

export const EARTH_RADIUS = 6_371_000;
export const MOON_RADIUS = 1_737_400;
export const SUN_RADIUS = 695_700_000;

const RAD = Math.PI / 180;

export const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const length = (a: Vec3) => Math.sqrt(dot(a, a));
export const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / length(a));
export const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

export function toVector({ lat, lon }: LatLon, radius = 1): Vec3 {
  const c = Math.cos(lat * RAD) * radius;
  return { x: c * Math.cos(lon * RAD), y: Math.sin(lat * RAD) * radius, z: c * Math.sin(lon * RAD) };
}

export function toLatLon(v: Vec3): LatLon {
  return { lat: Math.asin(Math.max(-1, Math.min(1, v.y / length(v)))) / RAD, lon: Math.atan2(v.z, v.x) / RAD };
}

/** Ángulo central en radianes, estable tanto para puntos muy próximos como casi antipodales. */
export function centralAngle(a: LatLon, b: LatLon): number {
  const u = toVector(a), v = toVector(b);
  return Math.atan2(length(cross(u, v)), dot(u, v));
}

/** Punto a una fracción t (0..1) del círculo máximo entre a y b. */
export function alongGreatCircle(a: LatLon, b: LatLon, t: number): LatLon {
  const w = centralAngle(a, b);
  const s = Math.sin(w);
  if (w < 1e-12) return a;
  if (s < 1e-9) {
    // Antipodales: cualquier meridiano es ruta mínima; se elige una perpendicular fija para que sea determinista
    const u = toVector(a);
    const axis = Math.abs(u.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    const side = normalize(sub(axis, scale(u, dot(axis, u))));
    return toLatLon(add(scale(u, Math.cos(w * t)), scale(side, Math.sin(w * t))));
  }
  return toLatLon(add(scale(toVector(a), Math.sin((1 - t) * w) / s), scale(toVector(b), Math.sin(t * w) / s)));
}

/** Contorno de un país para dibujarlo y localizar puntos con precisión (solo cliente). */
export type CountryShape = {
  id: string;
  name: string;
  /** Polígonos → anillos → [lon, lat, lon, lat, …]; el primer anillo es el exterior. */
  polygons: number[][][];
};

function insideRing(ring: number[], { lat, lon }: LatLon): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i]!, yi = ring[i + 1]!, xj = ring[j]!, yj = ring[j + 1]!;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function countryAt(countries: readonly CountryShape[], p: LatLon): CountryShape | undefined {
  return countries.find(c => c.polygons.some(([outer, ...holes]) => insideRing(outer!, p) && !holes.some(h => insideRing(h, p))));
}

/** Punto a cierta distancia y rumbo (en radianes) de otro. */
export function offset(p: LatLon, km: number, bearing: number): LatLon {
  const d = (km * 1000) / EARTH_RADIUS, r = Math.PI / 180, a = p.lat * r, lat = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(bearing));
  const lon = p.lon + Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(lat)) / r;
  return { lat: lat / r, lon: ((lon + 540) % 360) - 180 };
}
export const distanceKm = (a: LatLon, b: LatLon) => (centralAngle(a, b) * EARTH_RADIUS) / 1000;
