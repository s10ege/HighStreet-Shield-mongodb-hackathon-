// HUD counter, recall feed and shop popups. Pure rendering, no state.
import { el } from './dom.js';

// Shops are real FSA-registered businesses; their menus are generated for the demo.
const MENU_DISCLAIMER = 'Real FSA-registered business · menu is illustrative demo data';

const STATUS_TEXT = {
  live: 'Live · MongoDB change stream',
  down: 'Reconnecting to server…',
  mock: 'Mock data (?mock=1)',
};

export function renderStatus(node, status) {
  node.querySelector('.status-text').textContent = STATUS_TEXT[status] ?? status;
  node.className = `status ${status === 'live' || status === 'mock' ? 'live' : 'down'}`;
}

export function renderCounter({ count, red, amber }, exposures) {
  const total = exposures.length;
  const reds = exposures.filter((e) => e.level === 'red').length;
  if (count.textContent !== String(total)) {
    count.textContent = String(total);
    count.classList.remove('bump');
    void count.offsetWidth; // restart the CSS animation
    count.classList.add('bump');
  }
  count.classList.toggle('hot', total > 0);
  red.textContent = String(reds);
  amber.textContent = String(total - reds);
}

/** Top banner for the active simulated recall; pass null to hide it. */
export function renderBanner({ root, title, sub }, recall, exposures) {
  root.hidden = !recall;
  if (!recall) return;
  const allergen = (recall.allergens?.[0] ?? 'allergen').toUpperCase();
  title.textContent = `${allergen} RECALL`;
  sub.textContent = exposures.length
    ? `${exposures.length} shop${exposures.length === 1 ? '' : 's'} within 1.5 km sell it, even under other names`
    : 'Scanning shops within 1.5 km of Ramen Space…';
}

function recallItem(recall) {
  const allergens = (recall.allergens ?? []).map((a) => el('span', { className: 'tag', text: a }));
  const link = recall.url
    ? el('a', { href: recall.url, target: '_blank', rel: 'noopener', text: 'FSA notice' })
    : null;
  return el('li', { className: recall.simulated ? 'sim' : '' }, [
    el('div', { className: 'title', text: recall.title || recall._id }),
    el('div', { className: 'meta' }, [
      recall.simulated ? el('span', { className: 'tag sim', text: 'LIVE' }) : null,
      ...allergens,
      el('span', { text: recall.date ?? '' }),
      link,
    ]),
  ]);
}

export function renderFeed(node, recalls) {
  const items = recalls.length
    ? recalls.map(recallItem)
    : [el('li', { className: 'empty', text: 'No recalls yet' })];
  node.replaceChildren(...items);
}

/** Popup for an exposed shop (exposure) or a safe one (shop only). */
export function popupContent(shop, exposure) {
  const name = exposure?.shopName ?? shop?.name ?? 'Unknown shop';
  const sub = [shop?.type, shop?.postcode, shop?.rating && `Hygiene ${shop.rating}`].filter(Boolean).join(' · ');

  if (!exposure) {
    return el('div', { className: 'pop' }, [
      el('h3', { text: name }),
      el('div', { className: 'sub', text: sub }),
      el('span', { className: 'level safe', text: 'No exposure' }),
      shop?.menu?.length ? el('h4', { text: 'Menu' }) : null,
      shop?.menu?.length ? el('ul', {}, shop.menu.map((item) => el('li', { text: item }))) : null,
      el('p', { className: 'disclaimer', text: MENU_DISCLAIMER }),
    ]);
  }

  const label = exposure.level === 'red' ? 'PULL NOW' : 'CHECK STOCK';
  return el('div', { className: 'pop' }, [
    el('h3', { text: name }),
    el('div', { className: 'sub', text: `${sub}${sub ? ' · ' : ''}${exposure.distanceM} m from Ramen Space` }),
    el('span', { className: `level ${exposure.level}`, text: label }),
    el('h4', { text: 'Matched' }),
    el('ul', {}, (exposure.matched ?? []).map((m) =>
      el('li', {}, [
        `${m.item} - `,
        el('span', { className: 'via', text: m.via }),
        ` = ${m.allergen}`,
      ]),
    )),
    el('h4', { text: 'Checklist' }),
    el('ol', {}, (exposure.checklist ?? []).map((step) => el('li', { text: step }))),
    el('p', { className: 'disclaimer', text: MENU_DISCLAIMER }),
  ]);
}
