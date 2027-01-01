import { describe, expect, it } from 'vitest';
import { celestialAt, distanceKm, EARTH_RADIUS, length, normalize, dot, skyEvents, sub, toLatLon, toVector, scale } from '../src/index.ts';

describe('observatorio', () => {
  const events = skyEvents(Date.UTC(2027, 0, 1));
  it('encuentra los eclipses reales de 2027 y 2028 en orden', () => {
    expect(events.map(e => e.at)).toEqual(events.map(e => e.at).sort((a, b) => a - b));
    const e = events.find(x => x.title === 'Eclipse total de Sol')!; expect(new Date(e.at).toISOString()).toMatch(/^2027-08-02T10:0/); expect(distanceKm(e, { lat: 25.5, lon: 33.2 })).toBeLessThan(40); // máximo cerca de Luxor
  });
  it('en un eclipse total el eje Sol-Luna cruza el punto previsto', () => {
    const e = events.find(x => x.title === 'Eclipse total de Sol')!, sky = celestialAt(e.at), p = scale(toVector(e), EARTH_RADIUS);
    const apart = Math.acos(Math.min(1, dot(normalize(sub(sky.sun, p)), normalize(sub(sky.moon, p))))); expect(apart).toBeLessThan(0.0005); expect(1_737_400 / length(sub(sky.moon, p))).toBeGreaterThan(695_700_000 / length(sub(sky.sun, p)));
  });
  it('en junio el Sol está sobre el trópico de Cáncer', () => expect(toLatLon(celestialAt(events.find(e => e.title === 'Solsticio de junio')!.at).sun).lat).toBeCloseTo(23.4, 0));
});
