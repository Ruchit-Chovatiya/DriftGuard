import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CircleAlert, Crosshair, MapPin } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fmt, sensors, servicePath, statusTone, systemForField, systems } from './fleet'
import { Badge, Empty, Panel } from './ui'

const truckImage = `${import.meta.env.BASE_URL}images/delivery-truck.webp`

function SensorChart({ data, sensor, threshold, formatTime }) {
  const valid = data.flatMap(point => point.value == null ? [] : [point.value])
  if (!valid.length) return <Empty>No chart readings are available for this system.</Empty>
  const limits = threshold ? [...valid, threshold.warning, threshold.critical] : valid
  const low = Math.min(...limits)
  const high = Math.max(...limits)
  const padding = Math.max(0.14 * (high - low), 0.1)
  const current = data.at(-1)?.time

  return (
    <>
      <div className="sensor-chart" role="group" aria-label={`${sensor.name} chart`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart accessibilityLayer data={data} margin={{ top: 12, left: 0, right: 16, bottom: 0 }}>
            <CartesianGrid stroke="#dfe8e6" strokeDasharray="3 4" vertical={false} />
            <XAxis dataKey="time" type="number" stroke="#536c66" fontSize={11} minTickGap={28} tickFormatter={formatTime}
              domain={data.length === 1 ? [current, current + 1000] : ['dataMin', 'dataMax']}
              ticks={data.length === 1 ? [current] : undefined} />
            <YAxis stroke="#536c66" fontSize={11} width={40} domain={[low - padding, high + padding]}
              allowDataOverflow tickFormatter={value => fmt(value, 1)} />
            <Tooltip labelFormatter={formatTime} formatter={value => [`${fmt(value, 2)} ${sensor.unit}`.trim(), sensor.name]} />
            {threshold && <ReferenceLine y={threshold.warning} stroke="#ad6500" strokeDasharray="6 4"
              label={{ value: 'Warning', fill: '#8a4d00', position: 'insideTopLeft', fontSize: 11 }} />}
            {threshold && <ReferenceLine y={threshold.critical} stroke="#aa3746" strokeDasharray="2 4"
              label={{ value: 'Critical', fill: '#972435', position: 'insideTopLeft', fontSize: 11 }} />}
            <Line type="linear" dataKey="value" stroke="#16766a" strokeWidth={2.5} dot={data.length < 7} isAnimationActive={false} connectNulls={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="reading-details">
        <summary>Chart readings ({data.length})</summary>
        <div className="reading-table">
          <table>
            <thead><tr><th scope="col">Reading time</th><th scope="col">{sensor.name} {sensor.unit && `(${sensor.unit})`}</th></tr></thead>
            <tbody>{data.toReversed().map((point, index) => (
              <tr key={`${point.time}-${index}`}><td>{formatTime(point.time)}</td><td>{fmt(point.value, 2)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </>
  )
}

function TruckView({ conditions, active, select }) {
  return (
    <Panel title="Vehicle systems" extra={<small className="panel-note">Approximate locations</small>} className="vehicle-visual-panel">
      <div className="truck-stage" role="group" aria-label="Delivery truck with system hotspots">
        <img src={truckImage} width="1344" height="896" alt="Side view of an unbranded delivery truck, facing right" />
        {conditions.map(({ system, status }, index) => (
          <button type="button" className={`truck-point ${statusTone(status)} ${active === system.id ? 'chosen' : ''}`}
            aria-label={`Inspect ${system.name.toLowerCase()}, ${status.replaceAll('_', ' ').toLowerCase()}`}
            aria-pressed={active === system.id} key={system.id}
            style={{ left: `${system.position[0]}%`, top: `${system.position[1]}%` }}
            onClick={() => select(system.id)}>{index + 1}</button>
        ))}
      </div>
      <div className="system-list" role="group" aria-label="Component list">
        {conditions.map(({ system, status }, index) => (
          <button type="button" className="system-option" aria-pressed={active === system.id}
            key={system.id} onClick={() => select(system.id)}>
            <span className="system-number" aria-hidden="true">{index + 1}</span>
            <span>{system.shortName}</span><Badge status={status} />
          </button>
        ))}
      </div>
    </Panel>
  )
}

function SystemEvidence({ asset, current, selectedField, setField, readings, thresholds, formatTime, lastRecorded, historyError }) {
  const { system, issue, status } = current
  const warning = current.warning?.sensor_field === selectedField ? current.warning : null
  const sensor = sensors[selectedField]
  const threshold = thresholds?.[selectedField]
  const evidence = (asset.fault_explanations || []).find(item => item.component === system.id
    && (item.sensor_field === selectedField || item.parameter === sensor?.name))
  const recommendations = (asset.maintenance_recommendations || [])
    .filter(item => item.component === system.id && (item.problem === sensor?.name || !issue))
  const inspection = recommendations[0]?.recommendation || warning?.recommendation
  const operatorNote = lastRecorded ? 'Confirm fresh telemetry before acting on this reading.'
    : status === 'NOT_ASSESSED' || status === 'UNKNOWN' ? 'Confirm this system with an inspection and appropriate diagnostic data.'
      : 'Continue monitoring this system.'
  const points = readings.flatMap(event => {
    const time = Date.parse(event.timestamp)
    const value = event.telemetry?.[selectedField] == null ? null : Number(event.telemetry[selectedField])
    return Number.isFinite(time) ? [{ time, value: Number.isFinite(value) ? value : null }] : []
  })

  return (
    <Panel title={system.name} extra={<Badge status={status} />} className="system-evidence">
      {sensor && (
        <div className="system-reading">
          <div><span>{lastRecorded ? 'Last recorded reading' : sensor.name}</span>
            <strong>{fmt(asset.telemetry?.[selectedField], 2)} <small>{sensor.unit}</small></strong>
          </div>
          {system.fields.length > 1 && (
            <label className="field-label">Sensor
              <select value={selectedField} onChange={event => setField(event.target.value)}>
                {system.fields.map(field => <option key={field} value={field}>{sensors[field].name}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      {threshold && (
        <div className="limit-row">
          <span className="warning-limit">Warning {threshold.direction === 'low' ? '≤' : '≥'} {threshold.warning} {sensor.unit}</span>
          <span className="critical-limit">Critical {threshold.direction === 'low' ? '≤' : '≥'} {threshold.critical} {sensor.unit}</span>
        </div>
      )}
      {warning && <div className="evidence-callout forecast-note"><Crosshair size={19} aria-hidden="true" />
        <div><strong>Estimated crossing in {fmt(warning.remaining, 1)} s</strong><p>{warning.explanation}</p></div>
      </div>}
      {evidence && <div className="evidence-callout observed-note"><CircleAlert size={19} aria-hidden="true" />
        <div><strong>{lastRecorded ? 'Last recorded threshold event' : 'Observed threshold event'}</strong><p>{evidence.explanation}</p></div>
      </div>}
      {(status === 'NOT_ASSESSED' || status === 'UNKNOWN') &&
        <p className="muted-copy">{status === 'NOT_ASSESSED' ? 'No scoring rule is configured for this system.' : 'The required readings are incomplete.'}</p>}
      <div className="inspection">
        <h3>Recommended inspection</h3><p>{inspection || operatorNote}</p>
        {system.id === 'cooling' && (warning || evidence) && <small>A coolant trend alone does not identify the failed part.</small>}
        <Link className="primary-button" to={servicePath(asset.asset_id, system.id)}><MapPin size={17} aria-hidden="true" />Find a garage<ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      {historyError && <p className="muted-copy">Sensor history is temporarily unavailable.</p>}
      {sensor && <div className="system-trend"><h3>Recent {sensor.name.toLowerCase()}</h3>
        <SensorChart data={points} sensor={sensor} threshold={threshold} formatTime={formatTime} />
      </div>}
    </Panel>
  )
}

export default function VehicleDetail({ vehicle, readings, historyError, thresholds, formatTime, focusField }) {
  const { asset, freshness, forecasts } = vehicle
  const [params, setParams] = useSearchParams()
  const requested = params.get('system')
  const conditions = systems.map(system => {
    const component = asset.component_health?.[system.id]
    const issue = asset.detected_issues?.find(item => item.component === system.id && item.severity === component?.status)
      ?? asset.detected_issues?.find(item => item.component === system.id)
    const warning = forecasts.find(item => item.component === system.id)
    const status = issue?.severity ?? (warning ? 'FORECAST' : component?.status ?? 'NOT_ASSESSED')
    return { system, issue, warning, status }
  })
  const strongest = conditions.find(item => item.status === 'CRITICAL') ?? conditions.find(item => item.status === 'WARNING')
    ?? conditions.find(item => item.warning)
  const active = conditions.find(item => item.system.id === requested) ?? strongest
    ?? conditions.find(item => item.system === systemForField(focusField)) ?? conditions[0]
  const [fieldChoice, setFieldChoice] = useState(null)
  const legacyField = active.system.fields.find(field => sensors[field].name === active.issue?.parameter)
  const preferred = [active.issue?.sensor_field, legacyField, active.warning?.sensor_field, focusField, ...active.system.fields]
    .find(field => active.system.fields.includes(field))
  const field = fieldChoice?.system === active.system.id ? fieldChoice.field : preferred
  const lastRecorded = freshness !== 'RECENT'

  function select(system) {
    setFieldChoice(null)
    setParams({ system }, { replace: true })
  }

  return (
    <>
      <div className="context-row">
        <Link className="text-link" to="/"><ArrowLeft size={16} aria-hidden="true" />Fleet overview</Link>
        <Link className="text-link" to={`/alerts?truck=${encodeURIComponent(asset.asset_id)}`}>Vehicle incidents<ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      <div className="vehicle-context panel">
        <div><span>{lastRecorded ? 'Last recorded health' : 'Vehicle health'}</span><strong>{fmt(asset.health_score, 0)} / 100</strong><Badge status={asset.risk_level} /></div>
        <div><span>Data freshness</span><Badge status={freshness} /><small>Last seen {formatTime(Date.parse(asset.timestamp))}</small></div>
        <div><span>Forecast</span>{vehicle.forecast ? <Badge status="FORECAST" /> : <strong>{lastRecorded ? 'Unavailable' : 'None active'}</strong>}
          {vehicle.forecast && <small>{vehicle.forecast.parameter}</small>}
        </div>
      </div>
      {lastRecorded && <p className="state-notice">This view shows the last received snapshot. Check the feed before using it for a maintenance decision.</p>}
      <div className="vehicle-workspace">
        <TruckView conditions={conditions} active={active.system.id} select={select} />
        <SystemEvidence asset={asset} current={active} selectedField={field}
          setField={next => setFieldChoice({ system: active.system.id, field: next })}
          readings={readings} thresholds={thresholds} formatTime={formatTime} lastRecorded={lastRecorded} historyError={historyError} />
      </div>
      <details className="panel reading-details diagnostics">
        <summary>Diagnostics and experimental ML</summary>
        <p>{(asset.diagnostic_explanations || []).map(item => `${item.code} · ${item.description}`).join(' · ') || 'No diagnostic trouble code reported.'}</p>
        <Badge status={asset.ml_status} /><p>{asset.ml_explanation || 'ML output is unavailable for this vehicle.'}</p>
      </details>
    </>
  )
}
