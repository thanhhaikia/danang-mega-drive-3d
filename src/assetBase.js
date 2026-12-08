import * as THREE from 'three';

/** Root-absolute asset path ('/models/x.glb') resolved against the folder the build is served from. */
export function assetUrl(url) {
  return url.startsWith('/') && !url.startsWith('//') ? import.meta.env.BASE_URL + url.slice(1) : url;
}

THREE.DefaultLoadingManager.setURLModifier(assetUrl);
