import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/garages.js'

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value },
    status(code) { this.code = code; return this },
    json(data) { this.data = data; return this },
  }
}

test('rejects invalid coordinates before calling the garage provider', async () => {
  const invalid = response()
  await handler({ method: 'GET', url: '/api/garages?lat=91&lon=23' }, invalid)
  assert.equal(invalid.code, 400)
  const badMethod = response()
  await handler({ method: 'POST', url: '/api/garages' }, badMethod)
  assert.equal(badMethod.code, 405)
})

test('uses mapped coordinates, keeps unknown capability, and only returns valid named places', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).protocol, 'https:')
    assert.match(options.body.get('data'), /around:6500,23.023,72.571/)
    return {
      ok: true,
      json: async () => ({ elements: [
        { type: 'node', id: 12, lat: 23.026, lon: 72.573, tags: { name: 'Workshop One', hgv: 'yes', 'service:vehicle:radiator': 'yes' } },
        { type: 'node', id: 13, lat: 23.026, lon: 72.573, tags: { name: 'Workshop One' } },
        { type: 'way', id: 15, center: { lat: 23.029, lon: 72.573 }, tags: { name: 'Workshop Two', shop: 'tyres' } },
        { type: 'node', id: 16, lat: 23.03, lon: 72.57, tags: {} },
      ] }),
    }
  })
  const result = response()
  await handler({ method: 'GET', url: '/api/garages?lat=23.0225&lon=72.5714' }, result)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(result.code, 200)
  assert.equal(result.data.source, 'OpenStreetMap')
  const [first, second] = result.data.garages
  assert.deepEqual(result.data.garages.map(place => place.id), ['node/12', 'way/15'])
  assert.equal(first.commercial, true)
  assert.ok(first.services.includes('Cooling system'))
  assert.equal(second.commercial, null)
  assert.deepEqual(second.services, ['Tyres'])
  assert.ok(first.distance > 0 && first.distance < second.distance)
})

test('returns a service error when both Overpass mirrors fail', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: false }))
  const result = response()
  await handler({ method: 'GET', url: '/api/garages?lat=23&lon=72' }, result)
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(result.code, 502)
})
