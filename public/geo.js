// Small geometry helpers for GeoJSON in metres around Dalston.

export const RAMEN_SPACE = [-0.075, 51.5469]; // [lng, lat], from init.md
export const SEARCH_RADIUS_M = 1500;
export const RED_RADIUS_M = 500;

const METRES_PER_DEG_LAT = 111320;

/** Polygon ring approximating a circle of radiusM around [lng, lat]. */
export function circleRing([lng, lat], radiusM, steps = 64) {
  const dLat = radiusM / METRES_PER_DEG_LAT;
  const dLng = radiusM / (METRES_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
  const ring = Array.from({ length: steps }, (_, i) => {
    const t = (i / steps) * 2 * Math.PI;
    return [lng + dLng * Math.cos(t), lat + dLat * Math.sin(t)];
  });
  return [...ring, ring[0]];
}

export const circlePolygon = (center, radiusM, steps, properties = {}) => ({
  type: 'Feature',
  properties,
  geometry: { type: 'Polygon', coordinates: [circleRing(center, radiusM, steps)] },
});

/** [[west, south], [east, north]] box around center with radiusM margin. */
export function boundsAround([lng, lat], radiusM) {
  const dLat = radiusM / METRES_PER_DEG_LAT;
  const dLng = radiusM / (METRES_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
  return [[lng - dLng, lat - dLat], [lng + dLng, lat + dLat]];
}

export const featureCollection = (features) => ({ type: 'FeatureCollection', features });
