import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sensorHistory } from '../src/sensorHistory.js'

const replay = JSON.parse(readFileSync(new URL('../public/fleet-replay.json', import.meta.url)))
const readings = id => replay.frames.flatMap(frame => frame.health.filter(reading => reading.asset_id === id))
const time = second => Date.parse(replay.frames[second].timestamp)
const coolant = { name: 'Coolant temperature' }

test('marks the original forecast and measured crossing on the coolant history', () => {
  const { events } = sensorHistory(readings('TRUCK_001'), 'engine_coolant_temp_c', coolant, time(34), 1000)
  assert.deepEqual(events.map(({ kind, time }) => [kind, time]), [['forecast', time(11)], ['crossing', time(23)]])
})

test('ends the interrupted sensor line at the last observed reading and retains replay time', () => {
  const { data, events, points } = sensorHistory(readings('TRUCK_003'), 'engine_coolant_temp_c', coolant, time(34), 1000)
  assert.equal(points.length, 9)
  assert.equal(points.at(-1).time, time(8))
  assert.deepEqual(data.at(-1), { time: time(34), value: null })
  assert.equal(events.at(-1).time, time(8))
})

test('marks recovery only on a received normal reading', () => {
  const { events } = sensorHistory(readings('TRUCK_005'), 'electrical_battery_voltage', { name: 'Battery voltage' }, time(34), 1000)
  assert.equal(events.find(event => event.kind === 'recovery')?.time, time(25))
})
