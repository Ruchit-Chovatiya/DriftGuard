// Join consecutive alerts for the same asset and sensor, including forecast-to-fault transitions.
const MAX_GAP_MS = 5000
export const priorityOrder = { URGENT: 3, HIGH: 2, 'CHECK DATA': 1, ROUTINE: 0 }

export function groupIncidents(alerts) {
  const latestBySignal = new Map()
  const incidents = []
  const chronological = [...alerts].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))

  for (const event of chronological) {
    const signals = new Map()
    for (const [kind, readings] of [['forecast', event.early_warnings], ['threshold', event.detected_issues]]) {
      for (const reading of readings || []) {
        const signal = reading.parameter || reading.sensor_field || reading.component
        signals.set(signal, {
          kind, parameter: reading.parameter || reading.component,
          field: reading.sensor_field, component: reading.component,
          value: reading.current_value ?? reading.value, unit: reading.unit,
          severity: reading.severity, threshold: reading.warning_threshold ?? reading.threshold,
          explanation: reading.explanation ?? reading.reason, recommendation: reading.recommendation,
        })
      }
    }
    if (!signals.size) signals.set('data', { kind: 'data', parameter: 'Data quality' })

    for (const [signal, reading] of signals) {
      const key = `${event.asset_id}:${signal}`
      const timestamp = Date.parse(event.timestamp)
      let incident = latestBySignal.get(key)
      if (!incident || timestamp - incident.lastTime > MAX_GAP_MS) {
        incident = {
          id: `${key}:${event.event_id || event.timestamp}`,
          assetId: event.asset_id,
          parameter: reading.parameter,
          field: reading.field,
          component: reading.component,
          firstTime: timestamp,
          lastTime: timestamp,
          priority: event.priority,
          records: [],
        }
        latestBySignal.set(key, incident)
        incidents.push(incident)
      }
      incident.lastTime = timestamp
      if ((priorityOrder[event.priority] ?? -1) > (priorityOrder[incident.priority] ?? -1)) {
        incident.priority = event.priority
      }
      incident.field ||= reading.field
      incident.component ||= reading.component
      const recommendation = event.recommendations?.find(item => item.problem === reading.parameter)
        ?? event.recommendations?.find(item => item.component === reading.component
          || (reading.kind === 'data' && item.priority === 'CHECK DATA'))
      incident.records.push({ ...reading, event,
        explanation: (reading.kind === 'threshold' ? recommendation?.reason : reading.explanation)
          ?? reading.explanation ?? recommendation?.reason,
        recommendation: reading.recommendation ?? recommendation?.recommendation,
      })
    }
  }

  return incidents.sort((a, b) => b.lastTime - a.lastTime)
}
