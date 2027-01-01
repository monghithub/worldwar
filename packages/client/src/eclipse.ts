import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { Vector4 } from '@babylonjs/core/Maths/math.vector';

/**
 * Sombra de un astro sobre otro. En cada píxel compara el disco del Sol con el del astro que lo tapa,
 * así que la penumbra y el tamaño de la sombra salen de la geometría real.
 * Todo se mide en radios del cuerpo sombreado y desde su centro.
 */
export class EclipsePlugin extends MaterialPluginBase {
  /** xyz: centro del astro que tapa; w: su radio. */
  readonly occluder = new Vector4(0, 0, 1e6, 0);
  /** xyz: dirección al Sol; w: radio aparente del Sol en radianes. */
  readonly sun = new Vector4(1, 0, 0, 0.00465);
  private readonly light: Vector4;

  /** `residue`: luz que queda con el Sol tapado del todo. En la Luna es la que enrojece nuestra atmósfera. */
  constructor(material: PBRMaterial, residue: [number, number, number]) { super(material, 'Eclipse', 220, {}, true, true); this.light = new Vector4(...residue, 1); }

  override getClassName(): string { return 'EclipsePlugin'; }
  override isCompatible(): boolean { return true; }
  override getUniforms() {
    return { ubo: [{ name: 'occluder', size: 4, type: 'vec4' }, { name: 'eclipseSun', size: 4, type: 'vec4' }, { name: 'eclipseLight', size: 4, type: 'vec4' }], fragment: 'uniform vec4 occluder;\nuniform vec4 eclipseSun;\nuniform vec4 eclipseLight;' };
  }
  override bindForSubMesh(ubo: UniformBuffer): void { ubo.updateVector4('occluder', this.occluder); ubo.updateVector4('eclipseSun', this.sun); ubo.updateVector4('eclipseLight', this.light); }

  override getCustomCode(stage: string, language = ShaderLanguage.GLSL) {
    if (stage !== 'fragment') return null;
    const w = language === ShaderLanguage.WGSL;
    const num = (n: string, e: string) => (w ? `let ${n}: f32 = ${e};` : `float ${n} = ${e};`), v3 = (n: string, e: string) => (w ? `let ${n}: vec3f = ${e};` : `vec3 ${n} = ${e};`);
    const u = w ? 'uniforms.' : '', vec3 = w ? 'vec3f' : 'vec3', normal = w ? 'fragmentInputs.vNormalW' : 'vNormalW';
    // El seno con producto vectorial conserva la precisión en ángulos de segundos de arco, donde acos la pierde
    return { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: [
      v3('eclTo', `${u}occluder.xyz - normalize(${normal})`), num('eclDist', 'length(eclTo)'), v3('eclDir', 'eclTo / eclDist'),
      num('eclSep', `length(cross(eclDir, ${u}eclipseSun.xyz))`), num('eclR', `${u}occluder.w / eclDist`), num('eclS', `${u}eclipseSun.w`),
      num('eclIn', 'clamp((eclR + eclS - eclSep) / (2.0 * min(eclR, eclS) + 1e-9), 0.0, 1.0)'),
      num('eclCover', `smoothstep(0.0, 1.0, eclIn) * min(1.0, (eclR * eclR) / (eclS * eclS)) * step(0.0, dot(eclDir, ${u}eclipseSun.xyz))`),
      w ? `finalColor = vec4f(finalColor.rgb * mix(${vec3}(1.0), ${u}eclipseLight.xyz, eclCover), finalColor.a);` : `finalColor.rgb *= mix(${vec3}(1.0), ${u}eclipseLight.xyz, eclCover);`,
    ].join('\n') };
  }
}
