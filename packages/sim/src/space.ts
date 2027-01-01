import { BODIES } from './bodies.ts';
import { celestialAt } from './celestial.ts';
import { length, type LatLon } from './geo.ts';
import type { Satellite } from './types.ts';

const HOUR = 3_600_000;
export const ORBIT_ALTITUDE_KM = 600;
const ORBIT_PERIOD_H = 5801 / 3600;
const SIDEREAL_DAY_H = 23.9345;
const RAD = Math.PI / 180;
const G = 9.80665;
export const MOON_TRIP_HOURS = 72;

/** Punto que sobrevuela el satélite: órbita circular a 600 km vista desde la Tierra en rotación. */
export function satelliteGroundPoint(s: Satellite, now: number): LatLon {
  const h = (now - s.launchedAt) / HOUR;
  const u = (2 * Math.PI * h) / ORBIT_PERIOD_H, inc = s.inclination * RAD;
  const lon = s.node + Math.atan2(Math.cos(inc) * Math.sin(u), Math.cos(u)) / RAD - (360 * h) / SIDEREAL_DAY_H;
  return { lat: Math.asin(Math.sin(inc) * Math.sin(u)) / RAD, lon: ((((lon + 180) % 360) + 360) % 360) - 180 };
}

/** Aceleración del motor de las naves interplanetarias: ficción, para que Marte quede a un día largo. */
const THRUST = 4 * G;
let cached = { hour: NaN, km: {} as Record<string, number> };
/** Distancia real desde la Tierra, en metros, en esa hora de juego. */
export function distanceTo(body: string, now: number): number {
  const hour = Math.floor(now / HOUR);
  if (hour !== cached.hour) cached = { hour, km: Object.fromEntries(Object.entries(celestialAt(hour * HOUR).bodies).map(([id, b]) => [id, length(b.pos)])) };
  return cached.km[body]!;
}
/**
 * Duración de un viaje en horas. Órbita: 2. Luna: trayectoria clásica de 3 días. Resto del sistema solar: aceleración constante
 * y frenado a mitad de camino sobre la distancia real de ese día. Estrellas: curvatura a 1.000 veces la luz.
 */
export function travelHours(body: string, now: number, speedBonus: number): number {
  const info = BODIES[body]!;
  if (info.kind === 'orbit') return 2;
  if (info.kind === 'moon') return MOON_TRIP_HOURS / (1 + speedBonus);
  if (info.kind === 'star') return (info.lightYears! * 365.25 * 24) / 1000;
  return (2 * Math.sqrt(distanceTo(body, now) / THRUST)) / 3600 / (1 + speedBonus);
}
/** La estación vuela como un satélite, más baja e inclinada 51,6°. */
export const stationPoint = (foundedAt: number, now: number, lon: number): LatLon => satelliteGroundPoint({ id: '', owner: 0, launchedAt: foundedAt, inclination: 51.6, node: lon, scanReadyAt: 0 }, now);
