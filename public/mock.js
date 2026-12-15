// Mock data source for ?mock=1: same interface as source.js, but shops come
// from mock.json and a fake timer plays the backend's matcher. Lets the UI
// be built and demoed before (or without) the server.

/**
 * @typedef {Object} DataSource
 * @property {() => Promise<object[]>} loadShops
 * @property {() => Promise<object[]>} loadRecalls
 * @property {(recallId: string) => Promise<object[]>} loadExposures
 * @property {(allergen: string) => Promise<object>} simulate
 * @property {() => Promise<object>} reset
 * @property {(handlers: object) => () => void} subscribe
 */

const RAMEN_SPACE = [-0.075, 51.5469];
const SEARCH_RADIUS_M = 1500;
const RED_RADIUS_M = 500;
const EMIT_GAP_MS = 250;
const RECALLED_PRODUCT = {
  sesame: 'catering tahini (5 kg tubs)',
  peanut: 'satay sauce base',
  nuts: 'ground almond blend',
  milk: 'dairy-free spread',
  gluten: 'gluten-free flatbreads',
  egg: 'vegan mayonnaise',
};

const SYNONYMS = {
  sesame: ['sesame', 'tahini', 'hummus', 'houmous', 'halva', 'baba ganoush', "za'atar"],
  peanut: ['peanut', 'satay', 'groundnut', 'pad thai'],
  nuts: ['almond', 'hazelnut', 'walnut', 'pesto', 'praline', 'frangipane', 'cashew', 'pistachio', 'baklava'],
  milk: ['milk', 'cheese', 'butter', 'ghee', 'paneer', 'whey', 'cream', 'yoghurt'],
  gluten: ['wheat', 'bread', 'flour', 'pasta', 'couscous', 'seitan'],
  egg: ['egg', 'mayonnaise', 'meringue', 'aioli'],
};

function distanceM([lng1, lat1], [lng2, lat2]) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return Math.round(6371000 * 2 * Math.asin(Math.sqrt(a)));
}

function matchMenu(menu, allergen) {
  const words = SYNONYMS[allergen] ?? [allergen];
  return menu.flatMap((item) => {
    const via = words.find((word) => item.toLowerCase().includes(word));
    return via ? [{ item, via, allergen }] : [];
  });
}

function buildExposure(recall, shop, distance, matched) {
  const first = matched[0];
  return {
    recallId: recall._id,
    shopId: shop._id,
    shopName: shop.name,
    location: shop.location,
    distanceM: distance,
    level: distance <= RED_RADIUS_M ? 'red' : 'amber',
    matched,
    checklist: [
      `Pull ${first.item} from sale now`,
      `Check supplier lot codes for ${first.via}`,
      'Put an allergy notice at the till',
    ],
    createdAt: new Date().toISOString(),
  };
}

function findExposures(shops, recall) {
  const allergen = recall.allergens[0];
  return shops
    .map((shop) => ({ shop, distance: distanceM(RAMEN_SPACE, shop.location.coordinates) }))
    .filter(({ distance }) => distance <= SEARCH_RADIUS_M)
    .sort((a, b) => a.distance - b.distance)
    .map(({ shop, distance }) => ({ shop, distance, matched: matchMenu(shop.menu, allergen) }))
    .filter(({ matched }) => matched.length > 0)
    .map(({ shop, distance, matched }) => buildExposure(recall, shop, distance, matched));
}

/** @returns {DataSource} */
export function createMockSource() {
  const dataPromise = fetch('mock.json').then((res) => res.json());
  let handlers = null;
  let timers = [];
  let exposures = [];

  const clearTimers = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  return {
    loadShops: async () => (await dataPromise).shops,
    loadRecalls: async () => (await dataPromise).recalls,
    loadExposures: async (recallId) => exposures.filter((e) => e.recallId === recallId),

    async simulate(allergen = 'sesame') {
      const { shops } = await dataPromise;
      const product = RECALLED_PRODUCT[allergen] ?? `${allergen} ingredient`;
      const recall = {
        _id: `SIM-${Date.now()}`,
        title: `Simulated: wholesaler recalls ${product} because it contains undeclared ${allergen}`,
        allergens: [allergen],
        products: [product],
        date: new Date().toISOString().slice(0, 10),
        url: null,
        simulated: true,
      };
      clearTimers();
      exposures = findExposures(shops, recall);
      handlers?.onRecall(recall);
      timers = exposures.map((exposure, i) =>
        setTimeout(() => handlers?.onExposure(exposure), EMIT_GAP_MS * (i + 2)),
      );
      return recall;
    },

    async reset() {
      clearTimers();
      exposures = [];
      handlers?.onReset();
      return { ok: true };
    },

    subscribe(nextHandlers) {
      handlers = nextHandlers;
      setTimeout(() => nextHandlers.onStatus('mock'), 0);
      return () => {
        handlers = null;
      };
    },
  };
}
