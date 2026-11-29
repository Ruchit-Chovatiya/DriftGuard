import test from 'node:test'
import assert from 'node:assert/strict'
import { groupIncidents } from '../src/incidents.js'

function alert(id, second, extra = {}) {
  return {
    event_id: id, asset_id: 'TRUCK_001', priority: 'HIGH',
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString(),
    ...extra,
  }
}

test('joins a forecast to a legacy threshold event and keeps both readings', () => {
  const forecast = alert('forecast', 11, {
    early_warnings: [{ sensor_field: 'engine_coolant_temp_c', parameter: 'Coolant temperature', current_value: 90.8 }],
  })
  const threshold = alert('threshold', 12, {
    priority: 'URGENT', detected_issues: [{ parameter: 'Coolant temperature', value: 100.4 }],
  })
  const [incident, ...others] = groupIncidents([threshold, forecast])
  assert.equal(others.length, 0)
  assert.equal(incident.priority, 'URGENT')
  assert.deepEqual(incident.records.map(row => [row.kind, row.event.event_id]), [
    ['forecast', 'forecast'], ['threshold', 'threshold'],
  ])
})

test('keeps different vehicles, sensors, and separated episodes distinct', () => {
  const coolant = [{ parameter: 'Coolant temperature', value: 104 }]
  const incidents = groupIncidents([
    alert('first', 12, { detected_issues: coolant }),
    alert('second', 18, { detected_issues: coolant }),
    alert('other-asset', 18, { asset_id: 'TRUCK_002', detected_issues: coolant }),
    alert('other-sensor', 18, { detected_issues: [{ parameter: 'Battery voltage', value: 10 }] }),
  ])
  assert.equal(incidents.length, 4)
})
