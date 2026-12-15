// Wiring: picks the data source, holds the state, reacts to SSE events.
import { createApiSource } from './source.js';
import { createMockSource } from './mock.js';
import { createMap } from './map.js';
import { renderStatus, renderCounter, renderFeed, renderBanner, popupContent } from './panel.js';

const FEED_LIMIT = 20;
const isMock = new URLSearchParams(location.search).has('mock');
const source = isMock ? createMockSource() : createApiSource();
const $ = (id) => document.getElementById(id);

const ui = {
  status: $('status'),
  feed: $('feed'),
  allergens: $('allergens'),
  simulate: $('simulate'),
  simulateLabel: $('simulate-label'),
  reset: $('reset'),
  counter: { count: $('count'), red: $('count-red'), amber: $('count-amber') },
  banner: { root: $('banner'), title: $('banner-title'), sub: $('banner-sub') },
};

let view = null;
let shopsById = new Map();
let recalls = [];
let activeRecall = null; // the simulated recall currently on the map
let exposures = []; // exposures for activeRecall, one per shop
let allergen = 'sesame';

function renderExposureState() {
  renderCounter(ui.counter, exposures);
  renderBanner(ui.banner, activeRecall, exposures);
}

function showExposure(exposure) {
  if (exposures.some((e) => e.shopId === exposure.shopId && e.recallId === exposure.recallId)) return;
  exposures = [...exposures, exposure];
  view?.setLevel(exposure.shopId, exposure.level);
  renderExposureState();
}

function clearExposures(nextRecall = null) {
  activeRecall = nextRecall;
  exposures = [];
  view?.clearLevels();
  renderExposureState();
}

function addRecall(recall) {
  recalls = [recall, ...recalls.filter((r) => r._id !== recall._id)].slice(0, FEED_LIMIT);
  renderFeed(ui.feed, recalls);
  if (!recall.simulated) return;
  clearExposures(recall); // a new live recall starts a fresh map
  view?.scan();
}

function onReset() {
  recalls = recalls.filter((r) => !r.simulated);
  renderFeed(ui.feed, recalls);
  clearExposures();
}

function onShopClick(shopId) {
  const shop = shopsById.get(shopId);
  if (!shop) return;
  const exposure = exposures.find((e) => e.shopId === shopId);
  view.showPopup(shop.location.coordinates, popupContent(shop, exposure));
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

function selectAllergen(next) {
  allergen = next;
  ui.simulateLabel.textContent = `Simulate ${next} recall`;
  ui.allergens.querySelectorAll('.pill').forEach((pill) => {
    const isActive = pill.dataset.allergen === next;
    pill.classList.toggle('active', isActive);
    pill.setAttribute('aria-checked', String(isActive));
  });
}

async function loadShops() {
  try {
    const shops = await source.loadShops();
    shopsById = new Map(shops.map((shop) => [shop._id, shop]));
    view.setShops(shops);
  } catch (err) {
    console.error(err);
    renderStatus(ui.status, 'Could not load shops - is the server running?');
  }
}

async function loadRecalls() {
  try {
    recalls = await source.loadRecalls();
    renderFeed(ui.feed, recalls);
    const latest = recalls.find((r) => r.simulated);
    if (!latest) return;
    activeRecall = latest;
    const existing = await source.loadExposures(latest._id);
    existing.forEach(showExposure);
    renderExposureState();
  } catch (err) {
    console.error(err);
    renderFeed(ui.feed, recalls);
  }
}

async function init() {
  renderExposureState();
  renderFeed(ui.feed, recalls);
  view = await createMap('map', { onShopClick });
  if (isMock) window.shieldDebug = { view, exposures: () => exposures }; // test hook, mock mode only
  await loadShops();
  await loadRecalls();
  source.subscribe({
    onStatus: (status) => renderStatus(ui.status, status),
    onRecall: addRecall,
    onExposure: showExposure,
    onReset,
  });
}

ui.allergens.addEventListener('click', (e) => {
  const pill = e.target.closest('.pill');
  if (pill) selectAllergen(pill.dataset.allergen);
});
ui.simulate.addEventListener('click', () => withButton(ui.simulate, () => source.simulate(allergen)));
ui.reset.addEventListener('click', () => withButton(ui.reset, () => source.reset()));

init();
