import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { Scene } from '@babylonjs/core/scene';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector4 } from '@babylonjs/core/Maths/math.vector';
import { GRID, type Ground } from './ground.ts';

/** Ruido de valor en tres dimensiones, igual en los dos lenguajes. */
const NOISE = (w: boolean) => w ? `
fn edHash(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn edNoise(p: vec3f) -> f32 { let i = floor(p); let f0 = fract(p); let f = f0 * f0 * (3.0 - 2.0 * f0);
  return mix(mix(mix(edHash(i), edHash(i + vec3f(1.0, 0.0, 0.0)), f.x), mix(edHash(i + vec3f(0.0, 1.0, 0.0)), edHash(i + vec3f(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(edHash(i + vec3f(0.0, 0.0, 1.0)), edHash(i + vec3f(1.0, 0.0, 1.0)), f.x), mix(edHash(i + vec3f(0.0, 1.0, 1.0)), edHash(i + vec3f(1.0, 1.0, 1.0)), f.x), f.y), f.z); }` : `
float edHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float edNoise(vec3 p) { vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(edHash(i), edHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(edHash(i + vec3(0.0, 1.0, 0.0)), edHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(edHash(i + vec3(0.0, 0.0, 1.0)), edHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(edHash(i + vec3(0.0, 1.0, 1.0)), edHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }`;

/** Tres escalas, de unos 7 km a menos de 1. Con `if`, para no calcularlo cuando la cámara está lejos. */
const FINE = (w: boolean, name: string, near: string, n: string) => `${w ? `var ${name}: f32 = 0.5;` : `float ${name} = 0.5;`}\nif (${near}) { ${name} = edNoise(${n} * 900.0) * 0.45 + edNoise(${n} * 2700.0) * 0.33 + edNoise(${n} * 8100.0) * 0.22; }`;

/** Mezcla una capa de teselas (ground.ts) sobre el color del suelo. Sin niveles de mezcla automáticos: el nivel ya se elige por la altura. */
const TILES = (w: boolean, name: string, uv: string, info: string, cols: number, rows: number) => {
  const v2 = w ? 'vec2f' : 'vec2', v3 = w ? 'vec3f' : 'vec3', def = (n: string, type: 'f32' | 'vec2f' | 'vec4f', e: string) => (w ? `let ${n}: ${type} = ${e};` : `${{ f32: 'float', vec2f: 'vec2', vec4f: 'vec4' }[type]} ${n} = ${e};`);
  return [`if (${info}.w > 0.0) {`, def('gP', 'vec2f', `${v2}(${uv}.x, 0.5 - 0.5 * ${uv}.y) * ${info}.z`), def('gX', 'f32', `gP.x - ${info}.x - ${info}.z * floor((gP.x - ${info}.x) / ${info}.z)`), def('gY', 'f32', `gP.y - ${info}.y`),
    def('gEdge', 'f32', `min(min(gX, ${cols}.0 - gX), min(gY, ${rows}.0 - gY))`), 'if (gEdge > 0.0) {',
    def('gUv', 'vec2f', `fract(gP / ${v2}(${cols}.0, ${rows}.0))`), def('gC', 'vec4f', w ? `textureSampleLevel(${name}, ${name}Sampler, gUv, 0.0)` : `texture2DLodEXT(${name}, gUv, 0.0)`), def('gA', 'f32', 'gC.a * smoothstep(0.0, 0.12, gEdge)'),
    `surfaceAlbedo = mix(surfaceAlbedo, pow(gC.rgb / max(gC.a, 0.004), ${v3}(2.2)), gA); edReal = max(edReal, gA);`, '} }'].join('\n');
};

/** Suelo: teselas de detalle, sombra de las nubes, detalle fino al acercarse y oleaje en el reflejo del Sol. */
export class EarthDetailPlugin extends MaterialPluginBase {
  /** xyz: dirección al Sol; w: cercanía de la cámara, de 0 a 1. */
  readonly sun = new Vector4(1, 0, 0, 0);
  /** x: desplazamiento de las nubes en vueltas; y: fase del oleaje; z: su fuerza, 0 desde muy arriba; w: cuánto se ven las nubes. */
  readonly flow = new Vector4(0, 0, 0, 0);
  constructor(material: PBRMaterial, private readonly clouds: BaseTexture, private readonly ground: Ground) { super(material, 'EarthDetail', 205, {}, true, true); }

  override getClassName(): string { return 'EarthDetailPlugin'; }
  override isCompatible(): boolean { return true; }
  override getUniforms() { return { ubo: [{ name: 'edSun', size: 4, type: 'vec4' }, { name: 'edFlow', size: 4, type: 'vec4' }, { name: 'edUnder', size: 4, type: 'vec4' }, { name: 'edOver', size: 4, type: 'vec4' }], fragment: 'uniform vec4 edSun;\nuniform vec4 edFlow;\nuniform vec4 edUnder;\nuniform vec4 edOver;' }; }
  override getSamplers(samplers: string[]): void { samplers.push('cloudCover', 'groundUnder', 'groundOver'); }
  override isReadyForSubMesh(): boolean { return this.clouds.isReady() && this.ground.layers.every(l => l.texture.isReady()); }
  override bindForSubMesh(ubo: UniformBuffer, _s: Scene, _e: AbstractEngine, subMesh: SubMesh): void { ubo.updateVector4('edSun', this.sun); ubo.updateVector4('edFlow', this.flow); subMesh.effect?.setTexture('cloudCover', this.clouds); const [under, over] = this.ground.layers; ubo.updateVector4('edUnder', under.info); ubo.updateVector4('edOver', over.info); subMesh.effect?.setTexture('groundUnder', under.texture); subMesh.effect?.setTexture('groundOver', over.texture); }

  override getCustomCode(stage: string, language = ShaderLanguage.GLSL) {
    if (stage !== 'fragment') return null;
    const w = language === ShaderLanguage.WGSL, u = w ? 'uniforms.' : '', v3 = w ? 'vec3f' : 'vec3', v2 = w ? 'vec2f' : 'vec2', normal = w ? 'fragmentInputs.vNormalW' : 'vNormalW';
    const { cols, rows } = GRID, num = (n: string, e: string) => (w ? `let ${n}: f32 = ${e};` : `float ${n} = ${e};`), vec = (n: string, e: string) => (w ? `let ${n}: vec3f = ${e};` : `vec3 ${n} = ${e};`);
    const uv = `${v2}(0.5 + ${w ? 'atan2(edC.z, edC.x)' : 'atan(edC.z, edC.x)'} / 6.2831853 + ${u}edFlow.x, 0.5 + asin(clamp(edC.y, -1.0, 1.0)) / 3.14159265)`;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `${['cloudCover', 'groundUnder', 'groundOver'].map(n => (w ? `var ${n}Sampler: sampler;\nvar ${n}: texture_2d<f32>;` : `uniform sampler2D ${n};`)).join('\n')}${NOISE(w)}`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: [
        // La misma coordenada que usa la textura global, para que el detalle caiga justo encima
        w ? 'var edReal: f32 = 0.0;' : 'float edReal = 0.0;', TILES(w, 'groundUnder', w ? 'fragmentInputs.vMainUV1' : 'vMainUV1', `${u}edUnder`, cols, rows), TILES(w, 'groundOver', w ? 'fragmentInputs.vMainUV1' : 'vMainUV1', `${u}edOver`, cols, rows),
        vec('edN', `normalize(${normal})`), num('edDay', `dot(edN, ${u}edSun.xyz)`),
        // Se mira la nube que hay de camino al Sol. La altura está exagerada para que la sombra se distinga desde órbita
        vec('edC', `normalize(edN + (${u}edSun.xyz - edN * edDay) * 0.0035 / max(edDay, 0.18))`),
        num('edCover', w ? `textureSampleLevel(cloudCover, cloudCoverSampler, ${uv}, 1.0).r` : `texture2DLodEXT(cloudCover, ${uv}, 1.0).r`),
        // El mar es lo que tiene el azul muy por encima del rojo en la textura de la NASA
        num('edSea', 'smoothstep(1.5, 2.6, surfaceAlbedo.b / (surfaceAlbedo.r + 0.0003))'),
FINE(w, 'edFine', `${u}edSun.w > 0.0`, 'edN'),
        `surfaceAlbedo = surfaceAlbedo * (1.0 - 0.55 * ${u}edFlow.w * smoothstep(0.15, 0.8, edCover) * smoothstep(0.0, 0.15, edDay)) * (1.0 + ${u}edSun.w * (edFine - 0.5) * mix(1.1, 0.15, edSea) * (1.0 - 0.7 * edReal));`,
      ].join('\n'),
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: [
        // Babylon mete el bloque del color en una función aparte: aquí hay que volver a calcular
        vec('edM', `normalize(${normal})`), num('edWater', 'smoothstep(1.5, 2.6, surfaceAlbedo.b / (surfaceAlbedo.r + 0.0003))'),
        // Solo importa donde se refleja el Sol: agua, de día y mirando hacia el reflejo
        `if (${u}edFlow.z * edWater > 0.0 && dot(edM, ${u}edSun.xyz) > 0.3) {`,
        vec('edP', `edM * 700.0 + ${v3}(0.0, ${u}edFlow.y, ${u}edFlow.y * 0.7)`),
        // Dos ruidos repartidos en los tres ejes: con uno por eje y escala esta vista perdía 10 fps
        num('edA', 'edNoise(edP)'), num('edB', 'edNoise(edP * 0.21 + 9.1)'),
        `normalW = normalize(normalW + ${v3}(edA + edB - 1.0, (edA - edB) * 1.2, edB * 1.2 - edA * 0.6 - 0.3) * 0.2 * edWater * ${u}edFlow.z);`, '}',
      ].join('\n'),
    };
  }
}

/** Nubes: luz anaranjada cerca del terminador y bordes deshilachados de cerca. */
export class SunsetPlugin extends MaterialPluginBase {
  /** xyz: dirección al Sol; w: cercanía de la cámara, de 0 a 1. */
  readonly sun = new Vector4(1, 0, 0, 0);
  /** x: opacidad general, después del ruido de los bordes, que si no la desharía. */
  readonly veil = new Vector4(1, 0, 0, 0);
  constructor(material: PBRMaterial) { super(material, 'Sunset', 206, {}, true, true); }
  override getClassName(): string { return 'SunsetPlugin'; }
  override isCompatible(): boolean { return true; }
  override getUniforms() { return { ubo: [{ name: 'duskSun', size: 4, type: 'vec4' }, { name: 'duskVeil', size: 4, type: 'vec4' }], fragment: 'uniform vec4 duskSun;\nuniform vec4 duskVeil;' }; }
  override bindForSubMesh(ubo: UniformBuffer): void { ubo.updateVector4('duskSun', this.sun); ubo.updateVector4('duskVeil', this.veil); }
  override getCustomCode(stage: string, language = ShaderLanguage.GLSL) {
    if (stage !== 'fragment') return null;
    const w = language === ShaderLanguage.WGSL, v3 = w ? 'vec3f' : 'vec3', u = w ? 'uniforms.' : '', num = (n: string, e: string) => (w ? `let ${n}: f32 = ${e};` : `float ${n} = ${e};`);
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: NOISE(w),
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: [
        w ? 'let duN: vec3f = normalize(fragmentInputs.vNormalW);' : 'vec3 duN = normalize(vNormalW);', FINE(w, 'duFine', `${u}duskSun.w > 0.0 && finalColor.a > 0.01`, 'duN'),
        // El ruido solo muerde los bordes: el centro de una nube densa y el cielo despejado no cambian
        num('duA', `clamp(finalColor.a + (duFine - 0.5) * 6.0 * finalColor.a * (1.0 - finalColor.a) * ${u}duskSun.w, 0.0, 1.0)`),
        `finalColor = ${w ? 'vec4f' : 'vec4'}(finalColor.rgb * mix(${v3}(1.5, 0.72, 0.42), ${v3}(1.0), smoothstep(0.02, 0.3, dot(duN, ${u}duskSun.xyz))), duA * ${u}duskVeil.x);`,
      ].join('\n'),
    };
  }
}
