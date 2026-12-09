/**
 * The one mapping between the 3D world and WGS84. 1 world unit = 1 m; x points east and z south of
 * the origin (centre of Cầu Rồng), equirectangular, as in the OSM extract under public/gis.
 */
export const GEO_ORIGIN = { lat: 16.0611, lng: 108.22745 };
const M_PER_DEG_LAT = 110574;
const M_PER_DEG_LNG = 111320 * Math.cos((GEO_ORIGIN.lat * Math.PI) / 180);

export function worldToLatLng(x, z) {
  return { lat: GEO_ORIGIN.lat - z / M_PER_DEG_LAT, lng: GEO_ORIGIN.lng + x / M_PER_DEG_LNG };
}

export function latLngToWorld(lat, lng) {
  return { x: (lng - GEO_ORIGIN.lng) * M_PER_DEG_LNG, z: (GEO_ORIGIN.lat - lat) * M_PER_DEG_LAT };
}

/** Lat/lng of the north-west corner of a web-mercator map tile. */
export function tileToLatLng(tx, ty, zoom) {
  const n = 2 ** zoom;
  return { lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n))) * 180) / Math.PI, lng: (tx / n) * 360 - 180 };
}
