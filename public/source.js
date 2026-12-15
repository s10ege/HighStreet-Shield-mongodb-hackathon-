// Live data source: the HTTP API + Server-Sent Events from init.md's contract.
// Relative URLs only, so the page works on localhost, a LAN IP and the tunnel.

async function getJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`${options?.method ?? 'GET'} ${url} failed: ${res.status}`);
  return res.json();
}

const postJson = (url, body) =>
  getJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });

function parseEvent(handler) {
  return (event) => {
    try {
      handler(JSON.parse(event.data));
    } catch (err) {
      console.error('Bad SSE payload', event.type, err);
    }
  };
}

/** @returns {import('./mock.js').DataSource} */
export function createApiSource() {
  return {
    loadShops: () => getJson('/api/shops'),
    loadRecalls: () => getJson('/api/recalls'),
    loadExposures: (recallId) => getJson(`/api/exposures?recallId=${encodeURIComponent(recallId)}`),
    simulate: (allergen) => postJson('/api/recalls/simulate', { allergen }),
    reset: () => postJson('/api/reset'),

    subscribe({ onRecall, onExposure, onReset, onStatus }) {
      const stream = new EventSource('/api/stream');
      stream.addEventListener('open', () => onStatus('live'));
      stream.addEventListener('error', () => onStatus('down')); // EventSource retries by itself
      stream.addEventListener('recall', parseEvent(onRecall));
      stream.addEventListener('exposure', parseEvent(onExposure));
      stream.addEventListener('reset', () => onReset());
      return () => stream.close();
    },
  };
}
