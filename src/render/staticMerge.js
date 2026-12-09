import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CELL = 160;

/**
 * Replaces the plain static meshes under `roots` with one mesh per material per 160 m cell,
 * added to `target`. Instanced, skinned, multi-material and `userData.dynamic` meshes are left
 * alone, as is anything below an object flagged `userData.dynamic`.
 */
export function mergeStaticMeshes(roots, target) {
  const buckets = new Map();
  const taken = [];
  const visit = (o) => {
    if (o.userData.dynamic || !o.visible) return;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && o.geometry.attributes.position) {
      o.updateWorldMatrix(true, false);
      const e = o.matrixWorld.elements;
      const key = `${o.material.uuid}|${Math.floor(e[12] / CELL)},${Math.floor(e[14] / CELL)}|${o.castShadow ? 1 : 0}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { material: o.material, castShadow: o.castShadow, receiveShadow: o.receiveShadow, renderOrder: o.renderOrder, geos: [] }));
      b.geos.push(normalized(o));
      taken.push(o);
    }
    for (const c of o.children) visit(c);
  };
  target.updateWorldMatrix(true, false);
  const toTarget = target.matrixWorld.clone().invert();
  const rel = new THREE.Matrix4();

  function normalized(o) {
    const src = o.geometry;
    const g = new THREE.BufferGeometry();
    const count = src.attributes.position.count;
    g.setAttribute('position', floatCopy(src.attributes.position));
    g.setAttribute('normal', src.attributes.normal ? floatCopy(src.attributes.normal) : new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('uv', src.attributes.uv ? floatCopy(src.attributes.uv) : new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    g.setIndex(src.index ? Array.from(src.index.array) : [...Array(count).keys()]);
    g.applyMatrix4(rel.multiplyMatrices(toTarget, o.matrixWorld));
    if (o.matrixWorld.determinant() < 0) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    }
    return g;
  }

  for (const r of roots) visit(r);
  for (const o of taken) {
    const kids = [...o.children];
    if (kids.length) {
      // Keep the children (lights, sprites, nested groups) where they are
      const stand = new THREE.Group();
      stand.position.copy(o.position);
      stand.quaternion.copy(o.quaternion);
      stand.scale.copy(o.scale);
      for (const k of kids) stand.add(k);
      o.parent?.add(stand);
    }
    o.parent?.remove(o);
  }
  const out = [];
  for (const b of buckets.values()) {
    const geo = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    if (!geo) continue;
    if (b.geos.length > 1) b.geos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(geo, b.material);
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    mesh.renderOrder = b.renderOrder;
    mesh.matrixAutoUpdate = false;
    target.add(mesh);
    out.push(mesh);
  }
  return out;
}

function floatCopy(attr) {
  const f = new Float32Array(attr.count * attr.itemSize);
  for (let i = 0; i < attr.count; i++) {
    for (let k = 0; k < attr.itemSize; k++) f[i * attr.itemSize + k] = attr.getComponent(i, k);
  }
  return new THREE.BufferAttribute(f, attr.itemSize);
}
