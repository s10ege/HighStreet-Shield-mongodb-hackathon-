// Leaflet map: Ramen Space, the 1.5 km blast radius and one dot per shop.
/* global L */

export const RAMEN_SPACE = { lat: 51.5469, lng: -0.075 };
const START_ZOOM = 16;
const SEARCH_RADIUS_M = 1500;
const RED_RADIUS_M = 500;
const PULSE_MS = 2800;
const FIT_PADDING_TOP_LEFT = [330, 20]; // HUD on the left
const FIT_PADDING_BOTTOM_RIGHT = [410, 100]; // feed panel on the right, controls at the bottom

const STYLES = {
  grey: { radius: 7, color: '#c9d1d9', weight: 1, fillColor: '#8b949e', fillOpacity: 0.75 },
  amber: { radius: 11, color: '#fff3d6', weight: 2, fillColor: '#ffb020', fillOpacity: 0.95 },
  red: { radius: 13, color: '#ffffff', weight: 2, fillColor: '#ff3b3b', fillOpacity: 1 },
};

export function createMap(containerId) {
  const map = L.map(containerId, { zoomControl: false }).setView(RAMEN_SPACE, START_ZOOM);
  L.control.zoom({ position: 'bottomleft' }).addTo(map);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors · Data: Food Standards Agency (OGL v3)',
  }).addTo(map);

  const searchCircle = L.circle(RAMEN_SPACE, {
    radius: SEARCH_RADIUS_M, color: '#58a6ff', weight: 1, dashArray: '6 8', fillOpacity: 0.03, interactive: false,
  }).addTo(map);
  // Fit the whole 1.5 km blast radius into the area not covered by the HUD,
  // feed panel and controls, so every exposed shop is visible on the projector.
  map.fitBounds(searchCircle.getBounds(), { paddingTopLeft: FIT_PADDING_TOP_LEFT, paddingBottomRight: FIT_PADDING_BOTTOM_RIGHT });
  L.circle(RAMEN_SPACE, {
    radius: RED_RADIUS_M, color: '#ff3b3b', weight: 1, dashArray: '4 6', fillOpacity: 0.04, interactive: false,
  }).addTo(map);

  L.marker(RAMEN_SPACE, {
    icon: L.divIcon({ className: 'ramen-icon', html: '🍜', iconSize: [40, 40] }),
    zIndexOffset: 1000,
  })
    .bindTooltip('Ramen Space', { permanent: true, direction: 'top', offset: [0, -22], className: 'ramen-label' })
    .addTo(map);

  return map;
}

/** Adds a grey dot per shop. Returns a Map of shopId -> circleMarker. */
export function addShopMarkers(map, shops, onClick) {
  return new Map(
    shops
      .filter((shop) => Array.isArray(shop.location?.coordinates))
      .map((shop) => {
        const [lng, lat] = shop.location.coordinates;
        const marker = L.circleMarker([lat, lng], STYLES.grey).addTo(map);
        marker.on('click', () => onClick(shop._id, marker));
        return [shop._id, marker];
      }),
  );
}

export function paintMarker(marker, level) {
  marker.setStyle(STYLES[level] ?? STYLES.grey);
  if (level === 'grey') {
    marker.bringToBack();
    return;
  }
  marker.bringToFront();
  const path = marker.getElement();
  if (!path) return;
  path.classList.remove('pulse');
  void path.getBoundingClientRect(); // restart the CSS animation
  path.classList.add('pulse');
  setTimeout(() => path.classList.remove('pulse'), PULSE_MS);
}
