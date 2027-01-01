import { describe, expect, it } from 'vitest';
import {
  alongGreatCircle, celestialAt, centralAngle, countryAt, dot, EARTH_RADIUS, length, normalize, scale, toLatLon, toVector, type CountryShape,
} from '../src/index.ts';

const MADRID = { lat: 40.4168, lon: -3.7038 };
const TOKYO = { lat: 35.6762, lon: 139.6503 };

describe('geografía', () => {
  it('convierte lat/lon a vector y vuelta', () => {
    const p = toLatLon(toVector(MADRID, EARTH_RADIUS));
    expect(p.lat).toBeCloseTo(MADRID.lat, 9);
    expect(p.lon).toBeCloseTo(MADRID.lon, 9);
  });
  it('Madrid–Tokio mide unos 10.770 km', () => {
    expect((centralAngle(MADRID, TOKYO) * EARTH_RADIUS) / 1000).toBeGreaterThan(10_700);
    expect((centralAngle(MADRID, TOKYO) * EARTH_RADIUS) / 1000).toBeLessThan(10_850);
  });
  it('recorre a ritmo constante también entre antípodas', () => {
    const a = { lat: 0, lon: 0 }, b = { lat: 0, lon: 180 };
    expect(centralAngle(a, alongGreatCircle(a, b, 0.5))).toBeCloseTo(Math.PI / 2, 6);
    expect(centralAngle(b, alongGreatCircle(a, b, 1))).toBeCloseTo(0, 6);
  });
  it('respeta los huecos de un país', () => {
    const c: CountryShape = { id: 'X', name: 'X', polygons: [[[0, 0, 10, 0, 10, 10, 0, 10, 0, 0], [4, 4, 6, 4, 6, 6, 4, 6, 4, 4]]] };
    expect(countryAt([c], { lat: 1, lon: 1 })?.id).toBe('X');
    expect(countryAt([c], { lat: 5, lon: 5 })).toBeUndefined();
    expect(countryAt([c], { lat: 20, lon: 5 })).toBeUndefined();
  });
});

describe('efemérides', () => {
  it('la Luna se mantiene entre perigeo y apogeo y siempre enseña la misma cara', () => {
    for (let d = 0; d < 60; d++) {
      const s = celestialAt(Date.UTC(2027, 0, 1) + d * 86_400_000);
      expect(length(s.moon) / 1000).toBeGreaterThan(356_000);
      expect(length(s.moon) / 1000).toBeLessThan(407_000);
      // La libración no supera ~10,5°
      expect(dot(s.moonBasis.x, normalize(scale(s.moon, -1)))).toBeGreaterThan(Math.cos((10.5 * Math.PI) / 180));
    }
  });
  it('a mediodía UTC de un equinoccio el Sol está casi sobre lat 0, lon 0', () => {
    const p = toLatLon(celestialAt(Date.UTC(2027, 2, 20, 12)).sun);
    expect(Math.abs(p.lat)).toBeLessThan(0.5);
    expect(Math.abs(p.lon)).toBeLessThan(3);
  });
  it('en el solsticio de junio el Sol cae sobre el trópico de Cáncer, y a las 18 UTC sobre 90°O', () => {
    const p = toLatLon(celestialAt(Date.UTC(2027, 5, 21, 18)).sun);
    expect(p.lat).toBeCloseTo(23.4, 1);
    expect(p.lon).toBeGreaterThan(-91);
    expect(p.lon).toBeLessThan(-88);
  });
  it('el eclipse total del 2-8-2027 alinea Sol y Luna', () => {
    const s = celestialAt(Date.UTC(2027, 7, 2, 10, 7));
    expect(Math.acos(dot(normalize(s.sun), normalize(s.moon))) * (180 / Math.PI)).toBeLessThan(0.5);
  });
});
