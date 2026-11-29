import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fmt, sensors, systems } from './fleet'
import { sensorHistory } from './sensorHistory.js'
import { Empty, Panel } from './ui'

const eventColors = { forecast: '#235bd4', crossing: '#9c5205', recovery: '#1c704e', last: '#535e70' }

export default function SensorHistory({ field, setField, readings, threshold, formatTime, now, gapMs, error }) {
  const sensor = sensors[field]
  const { data, events, points } = sensor ? sensorHistory(readings, field, sensor, now, gapMs) : { data: [], events: [], points: [] }
  const values = points.flatMap(point => point.value == null ? [] : [point.value])
  const limits = [threshold?.warning, threshold?.critical].filter(Number.isFinite)
  const low = Math.min(...values, ...limits)
  const high = Math.max(...values, ...limits)
  const padding = Math.max(0.14 * (high - low), 0.1)
  const start = data[0]?.time
  const end = Math.max(data.at(-1)?.time, start + 1000)
  const unit = sensor?.unit

  return (
    <Panel title="Sensor History" className="history-panel" extra={<label className="field-label">Sensor
      <select value={field || ''} onChange={event => setField(event.target.value)}>
        {!field && <option value="">Choose a sensor</option>}
        {systems.filter(system => system.fields.length).map(system => <optgroup key={system.id} label={system.name}>
          {system.fields.map(key => <option key={key} value={key}>{sensors[key].name}</option>)}
        </optgroup>)}
      </select>
    </label>}>
      {error && <p className="state-notice">History is temporarily unavailable. Showing any previously received readings.</p>}
      {!values.length ? <Empty>{sensor ? 'No readings are available for this sensor.' : 'This component has no monitored sensor. Choose a sensor to inspect its history.'}</Empty> : <>
        <div className="chart-legend" aria-label="Sensor and threshold legend">
          <span><i className="signal-swatch" />{sensor.name}{unit && ` (${unit})`}</span>
          {Number.isFinite(threshold?.warning) && <span><i className="warning-swatch" />Warning {threshold.direction === 'low' ? '≤' : '≥'} {threshold.warning} {unit}</span>}
          {Number.isFinite(threshold?.critical) && <span><i className="critical-swatch" />Critical {threshold.direction === 'low' ? '≤' : '≥'} {threshold.critical} {unit}</span>}
        </div>
        <div className="sensor-chart" role="group" aria-label={`${sensor.name} chart${unit ? ` in ${unit}` : ''}`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart accessibilityLayer data={data} margin={{ top: 9, left: 3, right: 22, bottom: 26 }}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 4" vertical={false} />
              <XAxis dataKey="time" type="number" stroke="#516076" fontSize={11} minTickGap={23} tickFormatter={formatTime}
                domain={[start, end]} ticks={start === data.at(-1)?.time ? [start] : undefined}
                label={{ value: 'Reading time', position: 'insideBottom', offset: -12, fill: '#475569', fontSize: 12 }} />
              <YAxis stroke="#516076" fontSize={11} width={62} domain={[low - padding, high + padding]}
                allowDataOverflow tickFormatter={value => fmt(value, 1)}
                label={{ value: unit ? `Reading (${unit})` : 'Reading', angle: -90, position: 'insideLeft', fill: '#475569', fontSize: 11, offset: 8, style: { textAnchor: 'middle' } }} />
              <Tooltip filterNull={false} isAnimationActive={false} content={({ active, label }) => {
                if (!active || label == null) return null
                const value = data.find(point => point.time === Number(label))?.value
                return <div className="chart-tooltip"><span>{formatTime(Number(label))}</span>
                  <strong>{value == null ? 'No reading' : `${fmt(value, 2)} ${unit}`.trim()}</strong></div>
              }} />
              {Number.isFinite(threshold?.warning) && <ReferenceLine y={threshold.warning} stroke="#a35600" strokeWidth={1.5} strokeDasharray="7 4" />}
              {Number.isFinite(threshold?.critical) && <ReferenceLine y={threshold.critical} stroke="#b32f45" strokeWidth={1.5} strokeDasharray="3 3" />}
              {events.map(event => <ReferenceLine key={`${event.kind}-${event.time}`} x={event.time} stroke={eventColors[event.kind]} strokeDasharray="4 3" />)}
              <Line type="linear" dataKey="value" stroke="#215cde" strokeWidth={2.6} dot={{ r: 2.2 }} activeDot={{ r: 5 }}
                isAnimationActive={false} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        {!!events.length && <ul className="chart-events" aria-label="Sensor events">
          {events.map(event => <li key={`${event.kind}-${event.time}`}>
            <i style={{ background: eventColors[event.kind] }} aria-hidden="true" /><strong>{formatTime(event.time)}</strong> {event.label}
          </li>)}
        </ul>}
        <details className="reading-details">
          <summary>Chart readings ({values.length})</summary>
          <div className="reading-table">
            <table>
              <thead><tr><th scope="col">Reading time</th><th scope="col">{sensor.name} {unit && `(${unit})`}</th></tr></thead>
              <tbody>{points.toReversed().map((point, index) => (
                <tr key={`${point.time}-${index}`}><td>{formatTime(point.time)}</td><td>{point.value == null ? 'Missing' : fmt(point.value, 2)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </details>
      </>}
    </Panel>
  )
}
