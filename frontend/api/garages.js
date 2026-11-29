import { coordinates, distanceKm } from '../src/geo.js'

const upstreams = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
]
const serviceTags = {
  'service:vehicle:radiator': 'Cooling system',
  'service:vehicle:cooling_system': 'Cooling system',
  'service:vehicle:electrical': 'Electrical and batteries',
  'service:vehicle:battery': 'Electrical and batteries',
  'service:vehicle:transmission': 'Transmission',
  'service:vehicle:brakes': 'Brakes',
  'service:vehicle:tyres': 'Tyres',
  'service:vehicle:engine': 'Engine diagnostics',
}

async function nearby(origin) {
  const near = `around:6500,${origin.lat.toFixed(3)},${origin.lon.toFixed(3)}`
  const query = `[out:json][timeout:5];(nwr["shop"="car_repair"](${near});nwr["shop"="tyres"](${near});nwr["service"="vehicle_repair"](${near}););out center 80;`
  for (const upstream of upstreams) {
    try {
      const response = await fetch(upstream, {
        method: 'POST',
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(4300),
        headers: { Accept: 'application/json', 'User-Agent': 'DriftGuard-Replay/1.0 (+https://driftguard-replay.vercel.app/)' },
      })
      if (!response.ok) continue
      const data = await response.json()
      if (!Array.isArray(data.elements) || data.remark) continue
      return data.elements
    } catch { /* Try the alternate public mirror. */ }
  }
  throw new Error('OpenStreetMap garage lookup unavailable')
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Use GET for garage lookup.' })
  }
  const { searchParams } = new URL(req.url, 'http://localhost')
  const origin = coordinates(searchParams.get('lat'), searchParams.get('lon'))
  if (!origin) return res.status(400).json({ error: 'Enter a valid latitude and longitude.' })
  try {
    const unique = new Map()
    for (const element of await nearby(origin)) {
      const tags = element.tags || {}
      const point = coordinates(element.lat ?? element.center?.lat, element.lon ?? element.center?.lon)
      if (!point || !tags.name || !['node', 'way', 'relation'].includes(element.type) || !Number.isSafeInteger(element.id)) continue
      const services = Object.entries(serviceTags).filter(([tag]) => tags[tag] === 'yes').map(([, name]) => name)
      if (tags.shop === 'tyres') services.push('Tyres')
      else services.push('General vehicle repair')
      const key = `${tags.name.toLowerCase()}:${point.lat.toFixed(4)}:${point.lon.toFixed(4)}`
      if (unique.has(key)) continue
      unique.set(key, {
        id: `${element.type}/${element.id}`, name: tags.name.slice(0, 140),
        point, distance: distanceKm(origin, point), services: [...new Set(services)],
        commercial: tags.hgv === 'yes' || tags['service:vehicle:truck'] === 'yes' ? true : tags.hgv === 'no' ? false : null,
        address: [[tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' '),
          tags['addr:suburb'], tags['addr:city'], tags['addr:postcode']].filter(Boolean).join(', ').slice(0, 180),
      })
    }
    const garages = [...unique.values()].sort((a, b) => a.distance - b.distance).slice(0, 25)
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300')
    return res.status(200).json({ garages, source: 'OpenStreetMap' })
  } catch {
    return res.status(502).json({ error: 'Live garage lookup is temporarily unavailable.' })
  }
}
