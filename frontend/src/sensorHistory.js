export function sensorHistory(readings, field, sensor, now, gapMs) {
  const matches = item => item.sensor_field === field || item.parameter === sensor.name
  const points = readings.flatMap(event => {
    const time = Date.parse(event.timestamp)
    const value = event.telemetry?.[field] == null ? NaN : Number(event.telemetry[field])
    return Number.isFinite(time) ? [{
      time, value: Number.isFinite(value) ? value : null,
      forecast: event.early_warnings?.some(matches),
      crossing: event.detected_issues?.some(matches),
    }] : []
  }).sort((a, b) => a.time - b.time)

  const data = []
  const events = []
  let lastReading
  let previous
  for (const point of points) {
    const interrupted = previous && point.time - previous.time > gapMs
    if (interrupted) data.push({ time: previous.time + gapMs, value: null })
    data.push(point)
    if (point.value != null) {
      lastReading = point.time
      if (point.forecast && !events.some(event => event.kind === 'forecast')) {
        events.push({ kind: 'forecast', label: 'First forecast', time: point.time })
      }
      if (point.crossing && !previous?.crossing) {
        events.push({ kind: 'crossing', label: 'Threshold crossing', time: point.time })
      }
      if (previous?.crossing && !point.crossing && !interrupted) {
        events.push({ kind: 'recovery', label: 'Recovery', time: point.time })
      }
    }
    previous = point.value == null ? undefined : point
  }
  const end = data.at(-1)?.time
  if (lastReading != null && Number.isFinite(now) && now > lastReading + gapMs) {
    if (now > end) data.push({ time: now, value: null })
    events.push({ kind: 'last', label: 'Last received reading', time: lastReading })
  }
  return { data, events, points }
}
