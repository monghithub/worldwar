import * as A from 'astronomy-engine';
import { BODIES, hasView } from './bodies.ts';
import { add, cross, EARTH_RADIUS, MOON_RADIUS, normalize, scale, toLatLon, type LatLon, type Vec3 } from './geo.ts';

const AU = A.KM_PER_AU * 1000;
const RAD = Math.PI / 180;

/** Ejes locales de un cuerpo (X = meridiano 0, Y = norte, Z = 90°E) expresados en el mundo. */
export type Basis = { x: Vec3; y: Vec3; z: Vec3 };

const ECLIPTIC = 23.4393 * RAD;
/** Posición heliocéntrica J2000 ecuatorial (UA) a partir de elementos orbitales. */
function kepler([a, e, i, node, peri, m0, epoch]: NonNullable<(typeof BODIES)[string]['kepler']>, ut: number): Vec3 {
  const m = (m0 + (0.9856076686 / a ** 1.5) * (ut + 2451545 - epoch)) * RAD;
  let E = m;
  for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E), w = peri * RAD, o = node * RAD, c = i * RAD;
  const u = x * Math.cos(w) - y * Math.sin(w), v = x * Math.sin(w) + y * Math.cos(w);
  const X = u * Math.cos(o) - v * Math.cos(c) * Math.sin(o), Y = u * Math.sin(o) + v * Math.cos(c) * Math.cos(o), Z = v * Math.sin(c);
  return { x: X, y: Y * Math.cos(ECLIPTIC) - Z * Math.sin(ECLIPTIC), z: Y * Math.sin(ECLIPTIC) + Z * Math.cos(ECLIPTIC) };
}
const geocentric = (h: Vec3, time: A.AstroTime): Vec3 => { const e = A.HelioVector(A.Body.Earth, time); return { x: h.x - e.x, y: h.y - e.y, z: h.z - e.z }; };
const spun = (b: Basis, a: number): Basis => ({ x: add(scale(b.x, Math.cos(a)), scale(b.z, Math.sin(a))), y: b.y, z: add(scale(b.z, Math.cos(a)), scale(b.x, -Math.sin(a))) });

export type BodyState = { pos: Vec3; basis: Basis; radius: number };
const PLANETS: Record<string, [A.Body, number]> = {
  mercury: [A.Body.Mercury, 2_439_700], venus: [A.Body.Venus, 6_051_800], mars: [A.Body.Mars, 3_389_500], jupiter: [A.Body.Jupiter, 69_911_000],
  saturn: [A.Body.Saturn, 58_232_000], uranus: [A.Body.Uranus, 25_362_000], neptune: [A.Body.Neptune, 24_622_000],
};

export type Celestial = {
  /** Tierra, Luna y planetas con su posición, orientación y radio reales, por identificador. */
  bodies: Record<string, BodyState>;
  /** Metros, desde el centro de la Tierra. */
  moon: Vec3;
  sun: Vec3;
  moonBasis: Basis;
  /** Ejes J2000 (X = equinoccio, Y = polo norte celeste) para orientar el cielo estrellado. */
  starBasis: Basis;
};

const orbits = new Map<string, Vec3[]>();
/** Órbita de un planeta alrededor del Sol, en los ejes de `sky`, para dibujarla. */
export function orbitOf(id: string, sky: Celestial, at: number): Vec3[] {
  let points = orbits.get(id);
  if (!points) {
    const k = BODIES[id]?.kepler, body = id === 'earth' ? A.Body.Earth : id === 'pluto' ? A.Body.Pluto : PLANETS[id]?.[0];
    const days = k ? k[0] ** 1.5 * 365.25 : A.PlanetOrbitalPeriod(body!);
    orbits.set(id, (points = Array.from({ length: 121 }, (_, i) => { const t = new Date(at + ((i * days) / 120) * 86_400_000); return k ? kepler(k, A.MakeTime(t).ut) : A.HelioVector(body!, t); })));
  }
  const { x, y, z } = sky.starBasis, s = sky.sun;
  return points.map(p => ({
    x: s.x + AU * (p.x * x.x + p.y * z.x + p.z * y.x), y: s.y + AU * (p.x * x.y + p.y * z.y + p.z * y.y), z: s.z + AU * (p.x * x.z + p.y * z.z + p.z * y.z),
  }));
}

/**
 * Efemérides reales en el sistema fijo a la Tierra: el planeta no gira, giran el cielo, el Sol y la Luna.
 * Es función pura del instante, así que no hace falta transmitirla por red.
 */
export function celestialAt(gameTimeMs: number): Celestial {
  const time = A.MakeTime(new Date(gameTimeMs));
  const toDate = A.Rotation_EQJ_EQD(time);
  const spin = A.SiderealTime(time) * 15 * RAD;
  const c = Math.cos(spin), s = Math.sin(spin);

  const toWorld = (v: Vec3): Vec3 => {
    const d = A.RotateVector(toDate, new A.Vector(v.x, v.y, v.z, time));
    return { x: c * d.x + s * d.y, y: d.z, z: -s * d.x + c * d.y };
  };

  const orientation = (body: A.Body): Basis => {
    const axis = A.RotationAxis(body, time);
    const north = normalize(axis.north);
    const ra = axis.ra * 15 * RAD;
    const node: Vec3 = { x: -Math.sin(ra), y: Math.cos(ra), z: 0 };
    const east = cross(north, node);
    const w = axis.spin * RAD;
    const meridian: Vec3 = {
      x: Math.cos(w) * node.x + Math.sin(w) * east.x,
      y: Math.cos(w) * node.y + Math.sin(w) * east.y,
      z: Math.cos(w) * node.z + Math.sin(w) * east.z,
    };
    return { x: toWorld(meridian), y: toWorld(north), z: toWorld(cross(north, meridian)) };
  };
  const starlike: Basis = { x: toWorld({ x: 1, y: 0, z: 0 }), y: toWorld({ x: 0, y: 0, z: 1 }), z: toWorld({ x: 0, y: 1, z: 0 }) };
  /** Ejes del ecuador de un planeta que no giran con él: las lunas no deben arrastrarse con su rotación. */
  const equator = (b: Basis): Basis => { const x = normalize(cross(b.y, Math.abs(b.y.y) < 0.9 ? starlike.y : starlike.x)); return { x, y: b.y, z: cross(x, b.y) }; };
  const place = (body: A.Body) => scale(toWorld(A.GeoVector(body, time, false)), AU);
  const moon = place(A.Body.Moon), moonBasis = orientation(A.Body.Moon);
  const bodies: Celestial['bodies'] = {
    earth: { pos: { x: 0, y: 0, z: 0 }, basis: { x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 }, z: { x: 0, y: 0, z: 1 } }, radius: EARTH_RADIUS },
    moon: { pos: moon, basis: moonBasis, radius: MOON_RADIUS },
  };
  for (const [id, [body, radius]] of Object.entries(PLANETS)) bodies[id] = { pos: place(body), basis: orientation(body), radius };

  for (const [id, b] of Object.entries(BODIES)) {
    if (bodies[id] || !hasView(id) || b.parent) continue;
    const v = id === 'pluto' ? A.GeoVector(A.Body.Pluto, time, false) : geocentric(kepler(b.kepler!, time.ut), time);
    bodies[id] = { pos: scale(toWorld(v), AU), basis: spun(starlike, ((time.ut * 24) / b.spin!) * 2 * Math.PI), radius: b.radius! * 1000 };
  }
  const galilean = A.JupiterMoons(time);
  for (const [id, b] of Object.entries(BODIES)) {
    if (!b.parent) continue;
    const p = bodies[b.parent]!, turn = (2 * Math.PI * time.ut) / b.orbit![1] + (b.radius! % 7);
    const real = id === 'io' || id === 'europa' || id === 'ganymede' || id === 'callisto' ? toWorld(galilean[id]) : null;
    // Órbita circular en el ecuador del planeta (Ío, Europa, Ganímedes y Calisto, con efeméride propia), siempre mirando a él
    const away = real ? normalize(real) : add(scale(equator(p.basis).x, Math.cos(turn)), scale(equator(p.basis).z, Math.sin(turn)));
    const x = scale(away, -1), y = p.basis.y, z = normalize(cross(x, y));
    bodies[id] = { pos: add(p.pos, scale(away, b.orbit![0] * 1000)), basis: { x: normalize(cross(y, z)), y, z }, radius: b.radius! * 1000 };
  }

  return {
    bodies, moon, moonBasis, sun: place(A.Body.Sun),
    starBasis: { x: toWorld({ x: 1, y: 0, z: 0 }), y: toWorld({ x: 0, y: 0, z: 1 }), z: toWorld({ x: 0, y: 1, z: 0 }) },
  };
}

/** Algo que merece la pena mirar en el cielo de verdad. */
export type SkyEvent = { kind: 'solar' | 'lunar' | 'season'; title: string; text: string; at: number; lat: number; lon: number };
/** Próximos eclipses de Sol y de Luna y cambios de estación, por orden de fecha. */
export function skyEvents(from: number): SkyEvent[] {
  const out: SkyEvent[] = [], name = { total: 'total', annular: 'anular', partial: 'parcial', penumbral: 'penumbral' } as Record<string, string>;
  const under = (at: number, body: 'sun' | 'moon'): LatLon => toLatLon(celestialAt(at)[body]);
  for (let i = 0, e = A.SearchGlobalSolarEclipse(new Date(from)); i < 5; i++, e = A.NextGlobalSolarEclipse(e.peak)) {
    const at = e.peak.date.getTime(), p = e.latitude !== undefined && e.longitude !== undefined ? { lat: e.latitude, lon: e.longitude } : under(at, 'sun');
    out.push({ kind: 'solar', title: `Eclipse ${name[e.kind]} de Sol`, text: e.kind === 'total' ? 'La Luna tapa el Sol por completo. Sigue la mancha oscura.' : e.kind === 'annular' ? 'La Luna está lejos y deja un anillo de Sol: la sombra no llega a ser negra.' : 'Solo la penumbra toca la Tierra, cerca de un polo.', at, ...p });
  }
  for (let i = 0, e = A.SearchLunarEclipse(new Date(from)), n = 0; i < 12 && n < 3; i++, e = A.NextLunarEclipse(e.peak)) {
    if (String(e.kind) === 'penumbral') continue;
    const at = e.peak.date.getTime(); n++; out.push({ kind: 'lunar', title: `Eclipse ${name[e.kind]} de Luna`, text: 'La Tierra se pone delante del Sol. La luz que aún llega ha cruzado nuestra atmósfera, y por eso es roja.', at, lat: 0, lon: 0 });
  }
  const year = new Date(from).getUTCFullYear();
  for (const s of [A.Seasons(year), A.Seasons(year + 1)]) for (const [k, title, text] of [['mar_equinox', 'Equinoccio de marzo', 'El día y la noche duran casi lo mismo en todo el planeta.'], ['jun_solstice', 'Solsticio de junio', 'El Ártico tiene sol de medianoche y la Antártida no ve amanecer.'], ['sep_equinox', 'Equinoccio de septiembre', 'El límite entre el día y la noche pasa por los dos polos.'], ['dec_solstice', 'Solsticio de diciembre', 'Verano en el sur: la Antártida no conoce la noche.']] as const) {
    const at = s[k].date.getTime(); if (at > from && out.filter(x => x.kind === 'season').length < 4) out.push({ kind: 'season', title, text, at, ...under(at, 'sun') });
  }
  return out.sort((a, b) => a.at - b.at);
}
