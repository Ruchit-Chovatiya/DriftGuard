export const systems = [
  { id: 'cooling', name: 'Cooling system', shortName: 'Cooling', position: [94, 61], fields: ['engine_coolant_temp_c', 'cooling_coolant_level_pct'], service: 'Cooling system' },
  { id: 'engine', name: 'Engine', shortName: 'Engine', position: [86, 56], fields: ['engine_engine_temp_c', 'engine_oil_pressure_psi', 'engine_oil_level_pct'], service: 'Engine diagnostics' },
  { id: 'electrical', name: 'Electrical system', shortName: 'Electrical', position: [59, 70], fields: ['electrical_battery_voltage', 'electrical_alternator_voltage'], service: 'Electrical and batteries' },
  { id: 'transmission', name: 'Transmission', shortName: 'Transmission', position: [70, 67], fields: ['transmission_transmission_temp_c'], service: 'Transmission' },
  { id: 'brakes', name: 'Brakes', shortName: 'Brakes', position: [25, 68], fields: [], service: 'Brakes' },
  { id: 'tyres', name: 'Tyres', shortName: 'Tyres', position: [78, 75], fields: [], service: 'Tyres' },
  { id: 'intake', name: 'Air intake', shortName: 'Intake', position: [84, 41], fields: [], service: 'Engine diagnostics' },
  { id: 'vibration', name: 'Vibration', shortName: 'Vibration', position: [42, 69], fields: ['vibration_magnitude'], service: 'General vehicle repair' },
]

export const sensors = {
  engine_coolant_temp_c: { name: 'Coolant temperature', unit: '°C' },
  engine_engine_temp_c: { name: 'Engine temperature', unit: '°C' },
  engine_oil_pressure_psi: { name: 'Oil pressure', unit: 'psi' },
  engine_oil_level_pct: { name: 'Oil level', unit: '%' },
  cooling_coolant_level_pct: { name: 'Coolant level', unit: '%' },
  electrical_battery_voltage: { name: 'Battery voltage', unit: 'V' },
  electrical_alternator_voltage: { name: 'Alternator voltage', unit: 'V' },
  transmission_transmission_temp_c: { name: 'Transmission temperature', unit: '°C' },
  vibration_magnitude: { name: 'Vibration magnitude', unit: '' },
}

export function systemForField(field) {
  return systems.find(system => system.fields.includes(field))
}

export function vehiclePath(id, system, sensor) {
  const path = `/vehicles/${encodeURIComponent(id)}`
  const params = new URLSearchParams()
  if (system) params.set('system', system)
  if (sensor) params.set('sensor', sensor)
  return params.size ? `${path}?${params}` : path
}

export function servicePath(id, system) {
  const params = new URLSearchParams()
  if (id) params.set('truck', id)
  if (system) params.set('system', system)
  return params.size ? `/service?${params}` : '/service'
}

export function fleetRank({ asset, freshness, forecast }) {
  if (asset.risk_level === 'CRITICAL' && freshness === 'RECENT') return 0
  if (asset.risk_level === 'WARNING' && freshness === 'RECENT') return 1
  if (freshness !== 'RECENT') return 2
  if (forecast) return 3
  return asset.risk_level === 'NORMAL' ? 5 : 4
}

export function attentionReason({ asset, freshness, forecast }, formatTime) {
  const issue = asset.detected_issues?.find(item => item.severity === asset.risk_level) ?? asset.detected_issues?.[0]
  if (freshness === 'STALE') return { status: 'STALE', text: `Last seen ${formatTime(Date.parse(asset.timestamp))}` }
  if (freshness !== 'RECENT') return { status: freshness, text: 'Fresh telemetry unavailable' }
  if (issue) return { status: asset.risk_level, text: issue.parameter }
  if (forecast) return { status: 'FORECAST', text: forecast.parameter }
  return { status: asset.risk_level, text: asset.risk_level === 'NORMAL' ? 'Within configured thresholds' : 'Review available sensor data' }
}

export function fmt(value, digits = 1) {
  if (value == null || !Number.isFinite(Number(value))) return '—'
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: digits })
}

export const statusLabel = {
  NORMAL: 'Normal', CRITICAL: 'Critical', WARNING: 'Warning', FORECAST: 'Forecast',
  STALE: 'Stale', RECENT: 'Recent', OFFLINE: 'Offline', ONLINE: 'Connected',
  UNKNOWN: 'Unknown', NOT_ASSESSED: 'Unassessed', OPEN: 'Open',
  RESOLVED: 'Resolved', UNCONFIRMED: 'Unconfirmed', URGENT: 'Urgent', HIGH: 'High',
  'CHECK DATA': 'Check data', CONNECTING: 'Connecting',
}

export function statusTone(status) {
  if (['CRITICAL', 'URGENT', 'OFFLINE'].includes(status)) return 'red'
  if (['WARNING', 'HIGH', 'CHECK DATA'].includes(status)) return 'amber'
  if (['NORMAL', 'RECENT', 'ONLINE', 'RESOLVED'].includes(status)) return 'green'
  if (['FORECAST', 'OPEN'].includes(status)) return 'blue'
  return 'muted'
}
