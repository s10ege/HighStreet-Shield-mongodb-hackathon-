const { setTimeout: delay } = require('node:timers/promises')
const { matchMenu } = require('./synonyms')

async function processRecall(db, recall) {
  const shops = db.collection('shops').aggregate([{
    $geoNear: {
      near: { type: 'Point', coordinates: [-0.0750, 51.5469] },
      distanceField: 'distanceM',
      maxDistance: 1500,
      spherical: true,
    },
  }])

  const exposures = []
  for await (const shop of shops) {
    const matched = recall.allergens.flatMap(allergen => matchMenu(shop.menu, allergen))
    if (!matched.length) continue
    const { item, via } = matched[0]
    exposures.push({
      recallId: recall._id,
      shopId: shop._id,
      shopName: shop.name,
      location: shop.location,
      distanceM: Math.round(shop.distanceM),
      level: shop.distanceM <= 500 ? 'red' : 'amber',
      matched,
      checklist: [
        `Pull ${item} from sale now`,
        `Check supplier lot codes for ${via}`,
        'Put an allergy notice at the till',
      ],
      createdAt: new Date(),
    })
  }
  if (exposures.length) await db.collection('exposures').insertMany(exposures)
  console.log(`${recall._id}: ${exposures.length} exposures`)
}

async function watchInserts(collection, startAtOperationTime, handle) {
  let options = startAtOperationTime ? { startAtOperationTime } : {}
  while (true) {
    try {
      const stream = collection.watch([{ $match: { operationType: 'insert' } }], options)
      for await (const change of stream) {
        options = { resumeAfter: change._id }
        await handle(change)
      }
      options = {} // The collection was dropped and the stream invalidated.
    } catch (err) {
      console.error(`${collection.collectionName} watcher:`, err.message)
      if (err.code === 286) options = {} // Resume token is no longer in the oplog.
    }
    await delay(1000)
  }
}

async function startMatcher(db, broadcast) {
  const recalls = db.collection('recalls')
  const exposures = db.collection('exposures')
  const { operationTime } = await db.command({ ping: 1 })
  let cutoff = operationTime
  let queue = []
  let timer

  function sendNext() {
    timer = null
    if (!queue.length) return
    broadcast('exposure', queue.shift())
    timer = setTimeout(sendNext, 250)
  }

  // Serialize recall writes and resets so a match cannot finish after a reset.
  let pending = Promise.resolve()
  function serialize(work) {
    const result = pending.then(work)
    pending = result.catch(err => console.error(err.message))
    return result
  }

  watchInserts(recalls, operationTime, change => serialize(async () => {
    if (cutoff && change.clusterTime && change.clusterTime.lessThanOrEqual(cutoff)) return
    const recall = change.fullDocument
    broadcast('recall', recall)
    if (recall.simulated === true) await processRecall(db, recall)
  }))

  watchInserts(exposures, operationTime, change => {
    if (cutoff && change.clusterTime && change.clusterTime.lessThanOrEqual(cutoff)) return
    queue.push(change.fullDocument)
    if (!timer) sendNext()
  })

  return () => serialize(async () => {
    // Ignore delayed change events from before the reset.
    await db.client.withSession(async session => {
      await recalls.deleteMany({ simulated: true }, { session })
      cutoff = session.operationTime
      await exposures.deleteMany({}, { session })
    })
    clearTimeout(timer)
    timer = null
    queue = []
    broadcast('reset', {})
  })
}

module.exports = { startMatcher }
