import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { Scene } from '@babylonjs/core/scene';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

/** Enciende la textura emisiva solo donde es de noche (transición a lo largo del crepúsculo). */
export class NightLightsPlugin extends MaterialPluginBase {
  readonly toSun = new Vector3(1, 0, 0);

  /** Blanco donde hay luz eléctrica; oscuro donde se ha ido. Proyección equirrectangular. */
  mask: BaseTexture | null = null;

  constructor(material: PBRMaterial) {
    super(material, 'NightLights', 210, {}, true, true);
  }

  override getClassName(): string { return 'NightLightsPlugin'; }
  override isCompatible(): boolean { return true; }

  override getUniforms() {
    return { ubo: [{ name: 'toSun', size: 3, type: 'vec3' }], fragment: 'uniform vec3 toSun;' };
  }

  override getSamplers(samplers: string[]): void { samplers.push('lightsMask'); }
  override isReadyForSubMesh(): boolean { return this.mask?.isReady() ?? false; }
  override bindForSubMesh(ubo: UniformBuffer, _scene: Scene, _engine: AbstractEngine, subMesh: SubMesh): void { ubo.updateVector3('toSun', this.toSun); subMesh.effect?.setTexture('lightsMask', this.mask); }

  override getCustomCode(stage: string, language = ShaderLanguage.GLSL) {
    if (stage !== 'fragment') return null;
    const w = language === ShaderLanguage.WGSL, sun = w ? 'uniforms.toSun' : 'toSun', n = w ? 'fragmentInputs.vNormalW' : 'vNormalW';
    const uv = `${w ? 'vec2f' : 'vec2'}(0.5 + ${w ? `atan2(${n}.z, ${n}.x)` : `atan(${n}.z, ${n}.x)`} / 6.2831853, 0.5 + asin(clamp(normalize(${n}).y, -1.0, 1.0)) / 3.14159265)`;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: w ? 'var lightsMaskSampler: sampler;\nvar lightsMask: texture_2d<f32>;' : 'uniform sampler2D lightsMask;',
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `finalEmissive *= (1.0 - smoothstep(-0.12, 0.08, dot(normalW, ${sun}))) * ${w ? `textureSampleLevel(lightsMask, lightsMaskSampler, ${uv}, 0.0)` : `texture2D(lightsMask, ${uv})`}.r;`,
    };
  }
}
