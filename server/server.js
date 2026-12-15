const path = require('node:path')
const fs = require('node:fs')
const express = require('express')
const { MongoClient } = require('mongodb')
const { startMatcher } = require('./matcher')

require('dotenv').config({ path: path.join(__dirname, '../.env') })

const app = express()
const clients = new Set()

function broadcast(event, data) {
  const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  for (const client of clients) client.write(message)
}

app.use((req, res, next) => {
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  })
  if (req.method === 'OPTIONS') return res.sendStatus(204)
  next()
})
app.use(express.json())
app.use(express.static(path.join(__dirname, '../public')))

app.get('/api/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.flushHeaders()
  clients.add(res)
  res.on('close', () => clients.delete(res))
})

setInterval(() => {
  for (const client of clients) client.write(': heartbeat\n\n')
}, 15000).unref()

// Express 4 needs rejected promises forwarded to the error handler.
const route = handler => (req, res, next) => handler(req, res).catch(next)

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI)
  await client.connect()
  const db = client.db('shield')
  const shops = db.collection('shops')
  const recalls = db.collection('recalls')

  if (!(await shops.findOne())) console.warn('No shops in shield.shops. Checking for demo fixtures. Run npm run seed for real shops.')
  if (fs.existsSync(path.join(__dirname, 'fixtures.js'))) {
    try {
      await require('./fixtures').ensureShops(db)
    } catch (err) {
      console.warn('Could not load demo shops:', err.message)
    }
  }
  await shops.createIndex({ location: '2dsphere' })
  const reset = await startMatcher(db, broadcast)

  app.get('/api/health', route(async (req, res) => {
    res.json({ ok: true, shops: await shops.countDocuments() })
  }))
  app.get('/api/shops', route(async (req, res) => {
    res.json(await shops.find().toArray())
  }))
  app.get('/api/recalls', route(async (req, res) => {
    res.json(await recalls.find().sort({ date: -1, _id: -1 }).limit(20).toArray())
  }))
  app.get('/api/exposures', route(async (req, res) => {
    const { recallId } = req.query
    if (typeof recallId !== 'string' || !recallId) return res.status(400).json({ error: 'Expected recallId' })
    res.json(await db.collection('exposures').find({ recallId }).toArray())
  }))

  const products = new Map([
    ['sesame', 'tahini'], ['peanut', 'satay sauce'], ['nuts', 'pesto'],
    ['egg', 'mayonnaise'], ['milk', 'ghee'], ['gluten', 'couscous'],
    ['mustard', 'dressing'], ['soya', 'marinade'], ['celery', 'stock'], ['fish', 'sauce'],
    ['crustaceans', 'paste'], ['molluscs', 'sauce'], ['lupin', 'flour'], ['sulphur dioxide', 'dried fruit'],
  ])
  let lastId = 0
  app.post('/api/recalls/simulate', route(async (req, res) => {
    const { allergen = 'sesame' } = req.body
    if (typeof allergen !== 'string' || !products.has(allergen.trim().toLowerCase())) {
      return res.status(400).json({ error: 'Unsupported allergen' })
    }
    const name = allergen.trim().toLowerCase()
    const product = products.get(name)
    lastId = Math.max(Date.now(), lastId + 1)
    const recall = {
      _id: `SIM-${lastId}`,
      title: `Undeclared ${name} in ${product} supplied to London food outlets (simulated)`,
      allergens: [name],
      products: [product],
      date: new Date().toISOString().slice(0, 10),
      url: null,
      simulated: true,
    }
    await recalls.insertOne(recall)
    res.json(recall)
  }))

  app.post('/api/reset', route(async (req, res) => {
    await reset()
    res.json({ ok: true })
  }))
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Invalid request' })
    console.error(err.message)
    res.status(500).json({ error: 'Internal server error' })
  })

  const port = process.env.PORT || 3000
  app.listen(port, '0.0.0.0', () => console.log(`HighStreet Shield listening on port ${port}`))
}

main().catch(err => {
  console.error('Startup failed:', err.message)
  process.exit(1)
})
