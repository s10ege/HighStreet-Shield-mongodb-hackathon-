// 3D map view (MapLibre GL + free OpenFreeMap vector tiles, no key):
// extruded buildings, a tilted camera locked to the blast radius around
// Ramen Space, and glowing pillars that grow out of exposed shops.
/* global maplibregl */
import {
  RAMEN_SPACE, SEARCH_RADIUS_M, RED_RADIUS_M,
  circlePolygon, boundsAround, featureCollection,
} from './geo.js';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const COLORS = { grey: '#a9b8cf', amber: '#ffb020', red: '#ff3355' };
const PILLAR_HEIGHT_M = { red: 220, amber: 120 };
const PILLAR_RADIUS_M = 15;
const GROW_MS = 900;
const SCAN_MS = 1600;
const MAX_PAN_M = 2400; // how far from Ramen Space the camera may go
const ORBIT_DEG_PER_SEC = 1.5;
const POPUP_FOCUS_OFFSET = [0, 170]; // px below the padded centre
const CAMERA = { center: RAMEN_SPACE, zoom: 14.55, pitch: 58, bearing: -25 };
const PADDING = { top: 40, left: 340, right: 420, bottom: 110 }; // keep clear of HUD, feed, controls

const easeOut = (t) => 1 - (1 - t) ** 3;
const matchLevel = (values) => ['match', ['get', 'level'], 'red', values.red, 'amber', values.amber, values.grey];

function addBuildings(map) {
  if (map.getLayer('building')) map.setLayoutProperty('building', 'visibility', 'none');
  const height = ['coalesce', ['get', 'render_height'], 8];
  map.addLayer({
    id: 'buildings-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 13,
    paint: {
      'fill-extrusion-color': ['interpolate', ['linear'], height, 0, '#161c28', 30, '#202839', 80, '#2d3850'],
      'fill-extrusion-height': height,
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': 0.92,
    },
  });
}

function addRings(map) {
  map.addSource('rings', {
    type: 'geojson',
    data: featureCollection([
      circlePolygon(RAMEN_SPACE, SEARCH_RADIUS_M, 96, { kind: 'search' }),
      circlePolygon(RAMEN_SPACE, RED_RADIUS_M, 96, { kind: 'red' }),
    ]),
  });
  map.addLayer({
    id: 'ring-fill', type: 'fill', source: 'rings',
    paint: { 'fill-color': ['match', ['get', 'kind'], 'red', COLORS.red, '#4da3ff'], 'fill-opacity': ['match', ['get', 'kind'], 'red', 0.07, 0.035] },
  });
  map.addLayer({
    id: 'ring-line', type: 'line', source: 'rings',
    paint: { 'line-color': ['match', ['get', 'kind'], 'red', COLORS.red, '#4da3ff'], 'line-width': 1.5, 'line-opacity': 0.7, 'line-dasharray': [3, 3] },
  });
  map.addSource('scan', { type: 'geojson', data: featureCollection([]) });
  map.addLayer({ id: 'scan', type: 'line', source: 'scan', paint: { 'line-color': '#ffffff', 'line-width': 3, 'line-opacity': ['get', 'opacity'], 'line-blur': 2 } });
}

function addShopLayers(map) {
  map.addSource('shops', { type: 'geojson', data: featureCollection([]) });
  map.addSource('pillars', { type: 'geojson', data: featureCollection([]) });
  map.addLayer({
    id: 'shop-glow', type: 'circle', source: 'shops', filter: ['!=', ['get', 'level'], 'grey'],
    paint: { 'circle-radius': 40, 'circle-color': matchLevel(COLORS), 'circle-blur': 1, 'circle-opacity': 0.7, 'circle-pitch-alignment': 'map' },
  });
  map.addLayer({
    id: 'pillars', type: 'fill-extrusion', source: 'pillars',
    paint: { 'fill-extrusion-color': matchLevel(COLORS), 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 0.95 },
  });
  map.addLayer({
    id: 'shops', type: 'circle', source: 'shops',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, matchLevel({ red: 7, amber: 6, grey: 4 }), 16.5, matchLevel({ red: 13, amber: 11, grey: 8 })],
      'circle-color': matchLevel(COLORS),
      'circle-stroke-color': matchLevel({ red: '#ffffff', amber: '#fff4d6', grey: '#c3cad6' }),
      'circle-stroke-width': matchLevel({ red: 2, amber: 1.5, grey: 0.8 }),
      'circle-opacity': matchLevel({ red: 1, amber: 1, grey: 0.95 }),
      'circle-pitch-alignment': 'map',
    },
  });
}

function addRamenMarker(map) {
  const node = document.createElement('div');
  node.className = 'ramen';
  node.innerHTML = '<div class="ramen-pin">🍜</div><div class="ramen-name">Ramen Space</div>';
  new maplibregl.Marker({ element: node, anchor: 'bottom' }).setLngLat(RAMEN_SPACE).addTo(map);
}

function startOrbit(map) {
  let running = true;
  let last = performance.now();
  const stop = () => { running = false; };
  ['mousedown', 'touchstart', 'wheel'].forEach((evt) => map.getCanvas().addEventListener(evt, stop, { once: true }));
  const step = (now) => {
    if (!running) return;
    if (!map.isMoving()) map.setBearing(map.getBearing() + ((now - last) / 1000) * ORBIT_DEG_PER_SEC);
    last = now;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Creates the map and resolves once the style is loaded. */
export function createMap(containerId, { onShopClick }) {
  const map = new maplibregl.Map({
    container: containerId,
    style: STYLE_URL,
    ...CAMERA,
    minZoom: 13.6,
    maxZoom: 18,
    maxPitch: 70,
    maxBounds: boundsAround(RAMEN_SPACE, MAX_PAN_M),
    attributionControl: { compact: true, customAttribution: 'Data: Food Standards Agency (OGL v3)' },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-left');

  let shops = [];
  let exposed = new Map(); // shopId -> { level, startedAt }
  let popup = null;

  const shopFeatures = () => shops.map((shop) => ({
    type: 'Feature',
    properties: { shopId: shop._id, level: exposed.get(shop._id)?.level ?? 'grey' },
    geometry: shop.location,
  }));

  const renderShops = () => map.getSource('shops')?.setData(featureCollection(shopFeatures()));

  const renderPillars = (now) => {
    const byId = new Map(shops.map((shop) => [shop._id, shop]));
    const features = [...exposed.entries()].flatMap(([shopId, { level, startedAt }]) => {
      const shop = byId.get(shopId);
      if (!shop) return [];
      const h = PILLAR_HEIGHT_M[level] * easeOut(Math.min(1, (now - startedAt) / GROW_MS));
      return [circlePolygon(shop.location.coordinates, PILLAR_RADIUS_M, 20, { level, h })];
    });
    map.getSource('pillars')?.setData(featureCollection(features));
    const growing = [...exposed.values()].some(({ startedAt }) => now - startedAt < GROW_MS);
    if (growing) requestAnimationFrame(renderPillars);
  };

  const view = {
    setShops(nextShops) {
      shops = nextShops.filter((shop) => Array.isArray(shop.location?.coordinates));
      renderShops();
    },
    setLevel(shopId, level) {
      exposed = new Map(exposed).set(shopId, { level, startedAt: performance.now() });
      renderShops();
      requestAnimationFrame(renderPillars);
    },
    clearLevels() {
      exposed = new Map();
      renderShops();
      renderPillars(performance.now());
      view.closePopup();
    },
    /** Expanding white ring from Ramen Space out to the search radius. */
    scan() {
      const startedAt = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - startedAt) / SCAN_MS);
        const ring = circlePolygon(RAMEN_SPACE, Math.max(10, SEARCH_RADIUS_M * easeOut(t)), 96, { opacity: 1 - t });
        map.getSource('scan')?.setData(featureCollection(t < 1 ? [ring] : []));
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    showPopup(coordinates, node) {
      view.closePopup();
      // Glide the shop below screen centre so the popup clears the recall banner.
      map.easeTo({ center: coordinates, offset: POPUP_FOCUS_OFFSET, duration: 700 });
      popup = new maplibregl.Popup({ offset: 16, maxWidth: '380px', className: 'shop-popup' })
        .setLngLat(coordinates).setDOMContent(node).addTo(map);
    },
    closePopup() {
      popup?.remove();
      popup = null;
    },
    /** Screen pixel of a [lng, lat], used by the mock-mode test hook. */
    project: (coordinates) => map.project(coordinates),
  };

  return new Promise((resolve) => {
    map.on('load', () => {
      map.setPadding(PADDING);
      addBuildings(map);
      addRings(map);
      addShopLayers(map);
      addRamenMarker(map);
      ['shops', 'pillars'].forEach((layer) => {
        map.on('click', layer, (e) => onShopClick(e.features[0].properties.shopId, e.lngLat));
        map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
      });
      startOrbit(map);
      resolve(view);
    });
  });
}
