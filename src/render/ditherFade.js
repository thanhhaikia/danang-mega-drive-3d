export const DITHER_FADE_S = 0.3;

const DITHER_PARS = /* glsl */ `
uniform float uDitherFade;
`;
// Screen-door fade: each pixel is drawn or dropped against a fixed noise pattern, so no blending or sorting
const DITHER_DISCARD = /* glsl */ `
if (uDitherFade < 1.0) {
  float ditherNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (ditherNoise >= uDitherFade) discard;
}
`;

/**
 * Things that are switched on by distance (map tiles, tree cells) appear over DITHER_FADE_S through
 * a dithered copy of their materials instead of popping in. The copies are kept per object and
 * compiled once, so a fade neither adds draw calls nor compiles a shader.
 */
export class DitherFade {
  constructor() {
    this.fading = new Map(); // root -> { t, uniform, swaps: [[mesh, original, faded]] }
    this.copies = new WeakMap(); // root -> Map(original material -> faded copy)
  }

  _copy(root, uniform, material) {
    let own = this.copies.get(root);
    if (!own) this.copies.set(root, (own = new Map()));
    let copy = own.get(material);
    if (!copy) {
      copy = material.clone();
      const prev = material.onBeforeCompile;
      const prevKey = material.customProgramCacheKey;
      copy.onBeforeCompile = (shader, renderer) => {
        if (prev) prev.call(material, shader, renderer);
        shader.uniforms.uDitherFade = copy.userData.ditherUniform;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>' + DITHER_PARS)
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + DITHER_DISCARD);
      };
      copy.customProgramCacheKey = () => (prevKey ? prevKey.call(material) : '') + '|dither';
      own.set(material, copy);
    }
    copy.userData.ditherUniform = uniform;
    return copy;
  }

  /** Start fading `root` in; call when it turns visible. */
  appear(root) {
    if (this.fading.has(root)) return;
    const uniform = (root.userData.ditherUniform ??= { value: 0 });
    uniform.value = 0;
    const swaps = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const original = o.material;
      const faded = Array.isArray(original)
        ? original.map((m) => this._copy(root, uniform, m))
        : this._copy(root, uniform, original);
      swaps.push([o, original, faded]);
      o.material = faded;
    });
    this.fading.set(root, { t: 0, uniform, swaps });
  }

  /** Put the real materials back at once (the object was hidden again, or the scene is being reset). */
  finish(root) {
    const f = this.fading.get(root);
    if (!f) return;
    for (const [mesh, original, faded] of f.swaps) if (mesh.material === faded) mesh.material = original;
    this.fading.delete(root);
  }

  active() {
    return this.fading.size;
  }

  update(dt) {
    for (const [root, f] of this.fading) {
      f.t += dt;
      f.uniform.value = Math.min(1, f.t / DITHER_FADE_S);
      if (f.t >= DITHER_FADE_S || !root.visible) this.finish(root);
    }
  }
}

export const ditherFade = new DitherFade();
