import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// CC0 assets: HDRIs from Poly Haven, PBR surfaces from ambientCG (see public/ASSETS_CREDITS.md)
const HDRI_BY_ATMOSPHERE = {
  day: { url: '/hdri/day_kloofendal_2k.hdr', envIntensity: 1.0, bgIntensity: 1.0, exposure: 1.0 },
  sunset: { url: '/hdri/sunset_belfast_2k.hdr', envIntensity: 0.55, bgIntensity: 0.7, exposure: 0.85 },
  night: { url: '/hdri/night_satara_1k.hdr', envIntensity: 1.4, bgIntensity: 0.45, exposure: 1.0 },
};

const textureLoader = new THREE.TextureLoader();
export const realismUniforms = { uRealTime: { value: 0 } };
const pbrCache = new Map();

function loadPbrSource(name) {
  if (!pbrCache.has(name)) {
    const color = textureLoader.load(`/textures/${name}_color.jpg`);
    color.colorSpace = THREE.SRGBColorSpace;
    const normal = textureLoader.load(`/textures/${name}_normal.jpg`);
    const rough = textureLoader.load(`/textures/${name}_rough.jpg`);
    for (const t of [color, normal, rough]) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
    }
    pbrCache.set(name, { color, normal, rough });
  }
  return pbrCache.get(name);
}

/** Returns { map, normalMap, roughnessMap } sharing GPU images, with an independent UV repeat. */
export function getPbrMaps(name, repeatX = 1, repeatY = repeatX) {
  const src = loadPbrSource(name);
  const out = {};
  for (const [key, tex] of [
    ['map', src.color],
    ['normalMap', src.normal],
    ['roughnessMap', src.rough],
  ]) {
    const t = tex.clone();
    t.repeat.set(repeatX, repeatY);
    out[key] = t;
  }
  return out;
}

export function getWaterNormalMap(repeat = 24) {
  const t = textureLoader.load('/textures/water_normals.jpg');
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  return t;
}

function chainOnBeforeCompile(material, key, patch) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(material, shader, renderer);
    patch(shader);
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey.call(material) : '') + key;
  material.needsUpdate = true;
}

const WORLD_VARYINGS_VERT = /* glsl */ `
varying vec3 vRealWPos;
varying vec3 vRealWNrm;
`;
const WORLD_VARYINGS_VERT_MAIN = /* glsl */ `
{
  vec4 rwp = vec4( transformed, 1.0 );
  vec3 rwn = objectNormal;
  #ifdef USE_INSTANCING
    rwp = instanceMatrix * rwp;
    rwn = mat3( instanceMatrix ) * rwn;
  #endif
  rwp = modelMatrix * rwp;
  vRealWPos = rwp.xyz;
  vRealWNrm = normalize( mat3( modelMatrix ) * rwn );
}
`;

function injectWorldVaryings(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${WORLD_VARYINGS_VERT}`)
    .replace('#include <fog_vertex>', `#include <fog_vertex>\n${WORLD_VARYINGS_VERT_MAIN}`);
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <common>',
    `#include <common>\nvarying vec3 vRealWPos;\nvarying vec3 vRealWNrm;`
  );
}

/**
 * Samples map / normalMap / roughnessMap with world-space planar UVs (picked by dominant normal axis),
 * so stretched boxes & huge planes get correctly sized real-world texture detail.
 */
export function applyWorldSpaceUv(material, metersPerTile = 4, flow = null) {
  chainOnBeforeCompile(material, `|wuv${metersPerTile}${flow ? 'f' : ''}`, (shader) => {
    injectWorldVaryings(shader);
    shader.uniforms.uRealTime = realismUniforms.uRealTime;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nuniform float uRealTime;'
    );
    const mainIdx = shader.fragmentShader.indexOf('void main() {');
    const head = shader.fragmentShader.slice(0, mainIdx);
    let body = shader.fragmentShader.slice(mainIdx + 'void main() {'.length);
    // Chunks are still `#include`s at this point; expand the sampling ones so their UVs can be swapped
    for (const chunk of ['map_fragment', 'roughnessmap_fragment', 'normal_fragment_begin', 'normal_fragment_maps']) {
      body = body.replace(`#include <${chunk}>`, THREE.ShaderChunk[chunk]);
    }
    body = body.replace(/vMapUv|vNormalMapUv|vRoughnessMapUv/g, 'rWorldUv');
    shader.fragmentShader =
      head +
      `void main() {
  vec3 rAn = abs( vRealWNrm );
  vec2 rWorldUv = rAn.y > max( rAn.x, rAn.z ) ? vRealWPos.xz : ( rAn.x > rAn.z ? vRealWPos.zy : vRealWPos.xy );
  rWorldUv *= ${(1 / metersPerTile).toFixed(5)};
  ${flow ? `rWorldUv += uRealTime * vec2( ${flow[0].toFixed(4)}, ${flow[1].toFixed(4)} );` : ''}
` +
      body;
  });
  return material;
}

/**
 * Multiplies a material's base color by a tiled CC0 ground detail texture in world space,
 * hiding the blurriness of low-zoom satellite imagery up close (fades out with distance).
 */
export function applyGroundDetail(material, detailName = 'ground', metersPerTile = 7, strength = 0.75) {
  const maps = getPbrMaps(detailName, 1, 1);
  material.userData.detailMap = maps.map;
  chainOnBeforeCompile(material, `|gdet${detailName}`, (shader) => {
    injectWorldVaryings(shader);
    shader.uniforms.uDetailMap = { value: maps.map };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDetailMap;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec2 dUv = vRealWPos.xz * ${(1 / metersPerTile).toFixed(5)};
  vec3 det = texture2D( uDetailMap, dUv ).rgb * 0.6 + texture2D( uDetailMap, dUv * 0.173 ).rgb * 0.4;
  float camDist = length( vRealWPos - cameraPosition );
  float fade = ${strength.toFixed(3)} * ( 1.0 - smoothstep( 60.0, 520.0, camDist ) );
  vec3 detN = det / max( 0.05, dot( det, vec3( 0.333 ) ) );
  diffuseColor.rgb *= mix( vec3( 1.0 ), clamp( detN * 0.92, 0.0, 1.6 ), fade );
}`
      );
  });
  return material;
}

/** Image-based lighting & photographic sky backgrounds per atmosphere (lazy-loaded HDRIs). */
export class HdriEnvironment {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.loader = new RGBELoader();
    this.cache = new Map();
    this.mode = null;
    this.ready = false;
    this.onApplied = null;
  }

  _load(mode) {
    const cfg = HDRI_BY_ATMOSPHERE[mode];
    if (!this.cache.has(mode)) {
      this.cache.set(
        mode,
        new Promise((resolve, reject) => {
          this.loader.load(
            cfg.url,
            (hdr) => {
              hdr.mapping = THREE.EquirectangularReflectionMapping;
              const env = this.pmrem.fromEquirectangular(hdr).texture;
              resolve({ background: hdr, env });
            },
            undefined,
            reject
          );
        })
      );
    }
    return this.cache.get(mode);
  }

  setAtmosphere(mode) {
    const key = HDRI_BY_ATMOSPHERE[mode] ? mode : 'day';
    this.mode = key;
    this._apply(key);
    return this._load(key)
      .then((tex) => {
        if (this.mode !== key) return;
        this.scene.background = tex.background;
        this.scene.environment = tex.env;
        this.ready = true;
        this._apply(key);
        this.onApplied?.(key);
      })
      .catch((err) => console.warn('HDRI load warning:', err));
  }

  _apply(key) {
    const cfg = HDRI_BY_ATMOSPHERE[key];
    this.scene.environmentIntensity = cfg.envIntensity;
    this.scene.backgroundIntensity = cfg.bgIntensity;
    this.renderer.toneMappingExposure = cfg.exposure;
  }
}

/** HDR post-processing chain (MSAA render target + bloom + ACES/sRGB output), only on the high profile. */
export class PostFx {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.enabled = false;
    const ext = renderer.extensions;
    // Bloom and the HDR scene buffer both need renderable half-float targets; without them render directly
    this.supported = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.12, 0.35, 1.4);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  setAtmosphere(mode) {
    if (mode === 'night') {
      this.bloom.strength = 0.55;
      this.bloom.threshold = 1.05;
      this.bloom.radius = 0.5;
    } else if (mode === 'sunset') {
      this.bloom.strength = 0.22;
      this.bloom.threshold = 1.6;
      this.bloom.radius = 0.4;
    } else {
      this.bloom.strength = 0.12;
      this.bloom.threshold = 1.4;
      this.bloom.radius = 0.35;
    }
  }

  setSize(w, h) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  render(dt) {
    if (this.enabled && this.supported) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }
}
