// Wiring: picks the data source, holds the state, reacts to SSE events.
import { createApiSource } from './source.js';
import { createMockSource } from './mock.js';
import { createMap, addShopMarkers, paintMarker } from './map.js';
import { renderStatus, renderCounter, renderFeed, popupContent } from './panel.js';

const FEED_LIMIT = 20;
const isMock = new URLSearchParams(location.search).has('mock');
const source = isMock ? createMockSource() : createApiSource();

const ui = {
  status: document.getElementById('status'),
  feed: document.getElementById('feed'),
  allergen: document.getElementById('allergen'),
  simulate: document.getElementById('simulate'),
  reset: document.getElementById('reset'),
  counter: {
    count: document.getElementById('count'),
    red: document.getElementById('count-red'),
    amber: document.getElementById('count-amber'),
  },
};

const map = createMap('map');
let shopsById = new Map();
let markers = new Map();
let recalls = [];
let exposures = []; // exposures for the current simulated recall, one per shop

function showExposure(exposure) {
  if (exposures.some((e) => e.shopId === exposure.shopId && e.recallId === exposure.recallId)) return;
  exposures = [...exposures, exposure];
  const marker = markers.get(exposure.shopId);
  if (marker) paintMarker(marker, exposure.level);
  renderCounter(ui.counter, exposures);
}

function clearExposures() {
  exposures = [];
  markers.forEach((marker) => paintMarker(marker, 'grey'));
  map.closePopup();
  renderCounter(ui.counter, exposures);
}

function addRecall(recall) {
  recalls = [recall, ...recalls.filter((r) => r._id !== recall._id)].slice(0, FEED_LIMIT);
  renderFeed(ui.feed, recalls);
  if (recall.simulated) clearExposures(); // a new live recall starts a fresh map
}

function onShopClick(shopId, marker) {
  const exposure = exposures.find((e) => e.shopId === shopId);
  marker.bindPopup(popupContent(shopsById.get(shopId), exposure), { maxWidth: 360 }).openPopup();
}

async function withButton(button, action) {
  button.disabled = true;
  try {
    await action();
  } catch (err) {
    console.error(err);
    alert(`Something went wrong: ${err.message}`);
  } finally {
    button.disabled = false;
  }
}

async function restoreLatestRecall() {
  const latest = recalls.find((r) => r.simulated);
  if (!latest) return;
  const existing = await source.loadExposures(latest._id);
  existing.forEach(showExposure);
}

async function init() {
  renderCounter(ui.counter, exposures);
  source.subscribe({
    onStatus: (status) => renderStatus(ui.status, status),
    onRecall: addRecall,
    onExposure: showExposure,
    onReset: () => {
      recalls = recalls.filter((r) => !r.simulated);
      renderFeed(ui.feed, recalls);
      clearExposures();
    },
  });

  try {
    const shops = await source.loadShops();
    shopsById = new Map(shops.map((shop) => [shop._id, shop]));
    markers = addShopMarkers(map, shops, onShopClick);
  } catch (err) {
    console.error(err);
    renderStatus(ui.status, 'Could not load shops - is the server running?');
  }

  try {
    recalls = await source.loadRecalls();
    renderFeed(ui.feed, recalls);
    await restoreLatestRecall();
  } catch (err) {
    console.error(err);
    renderFeed(ui.feed, recalls);
  }
}

ui.allergen.addEventListener('change', () => {
  ui.simulate.textContent = `Simulate ${ui.allergen.value} recall`;
});
ui.simulate.addEventListener('click', () =>
  withButton(ui.simulate, () => source.simulate(ui.allergen.value)),
);
ui.reset.addEventListener('click', () => withButton(ui.reset, () => source.reset()));

init();
