export function coordinates(lat, lon) {
  if (lat == null || lon == null || String(lat).trim() === '' || String(lon).trim() === '') return null
  const point = { lat: Number(lat), lon: Number(lon) }
  return Number.isFinite(point.lat) && Math.abs(point.lat) <= 90
    && Number.isFinite(point.lon) && Math.abs(point.lon) <= 180 ? point : null
}

export function distanceKm(from, to) {
  const radians = degrees => degrees * Math.PI / 180
  const lat = radians(to.lat - from.lat)
  const lon = radians(to.lon - from.lon)
  const a = Math.sin(lat / 2) ** 2
    + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(lon / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)))
}
