const baseUrl = (process.argv[2] || 'http://localhost:3000').replace(/\/+$/, '');

async function requestJson(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${options?.method || 'GET'} ${url} failed (${res.status}): ${text}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function parseSseEvent(rawBlock) {
  let eventName = 'message';
  const dataLines = [];

  for (const line of rawBlock.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    const colonIdx = line.indexOf(':');
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    let value = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'event') eventName = value;
    else if (field === 'data') dataLines.push(value);
  }

  if (dataLines.length === 0) return null;

  const rawData = dataLines.join('\n');
  let data = rawData;
  try {
    data = JSON.parse(rawData);
  } catch {
    // keep raw string if not JSON
  }
  return { eventName, data };
}

async function main() {
  // 1. GET /api/health
  const health = await requestJson(`${baseUrl}/api/health`);
  console.log('health:', typeof health === 'string' ? health : JSON.stringify(health));

  // 2. GET /api/shops
  const shops = await requestJson(`${baseUrl}/api/shops`);
  const shopCount = Array.isArray(shops) ? shops.length : 0;
  console.log(`shops count: ${shopCount}`);

  // 3. Open GET /api/stream and read SSE body as a stream
  const controller = new AbortController();
  const streamRes = await fetch(`${baseUrl}/api/stream`, {
    headers: { Accept: 'text/event-stream' },
    signal: controller.signal,
  });

  if (!streamRes.ok || !streamRes.body) {
    throw new Error(`GET ${baseUrl}/api/stream failed (${streamRes.status})`);
  }

  let recallCount = 0;
  let exposureCount = 0;

  const readerTask = (async () => {
    const reader = streamRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');

        let sepIdx;
        while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);

          const evt = parseSseEvent(block);
          if (!evt) continue;

          if (evt.eventName === 'recall') recallCount += 1;
          if (evt.eventName === 'exposure') exposureCount += 1;

          const shopName = evt.data && typeof evt.data === 'object' ? evt.data.shopName || '-' : '-';
          const level = evt.data && typeof evt.data === 'object' ? evt.data.level || '-' : '-';
          console.log(`event=${evt.eventName} shop=${shopName} level=${level}`);
        }
      }
    } catch (err) {
      if (!controller.signal.aborted && err && err.name !== 'AbortError') {
        throw err;
      }
    } finally {
      reader.releaseLock();
    }
  })();

  // 4. POST /api/recalls/simulate {"allergen":"sesame"}
  const simulated = await requestJson(`${baseUrl}/api/recalls/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ allergen: 'sesame' }),
  });
  console.log('simulated:', typeof simulated === 'string' ? simulated : JSON.stringify(simulated));

  // 5. Collect events for 6 seconds
  await new Promise((resolve) => setTimeout(resolve, 6000));
  controller.abort();
  await readerTask;

  // 6. POST /api/reset
  await requestJson(`${baseUrl}/api/reset`, { method: 'POST' });

  if (recallCount >= 1 && exposureCount >= 1) {
    console.log(`PASS (recalls=${recallCount}, exposures=${exposureCount})`);
    process.exit(0);
  } else {
    console.error(`FAIL (recalls=${recallCount}, exposures=${exposureCount})`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err && err.message ? err.message : err);
  console.error('FAIL');
  process.exit(1);
});
