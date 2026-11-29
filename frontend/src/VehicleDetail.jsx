import { useCallback, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ChevronDown, CircleAlert, Clock3, Crosshair, MapPin, Search } from 'lucide-react'
import { fmt, sensors, servicePath, statusLabel, statusTone, systemForField, systems, vehiclePath } from './fleet'
import SensorHistory from './SensorHistory'
import { groupIncidents } from './incidents'
import { getApi, usePoll } from './telemetryApi'
import { Badge, Empty, Panel } from './ui'

const truckImage = `${import.meta.env.BASE_URL}images/delivery-truck.webp`

export function TruckPicker({ vehicles, selected }) {
  const [query, setQuery] = useState('')
  const picker = useRef(null)
  const trigger = useRef(null)
  const trucks = vehicles.map(({ asset }) => asset.asset_id).sort()
  const matches = trucks.filter(id => id.toLowerCase().includes(query.trim().toLowerCase()))

  function close() {
    picker.current.open = false
    setQuery('')
    trigger.current.focus()
  }

  return (
    <details className="truck-picker" ref={picker} onKeyDown={event => {
      if (event.key === 'Escape' && picker.current.open) close()
    }}>
      <summary ref={trigger}><span>Truck ID</span><strong>{selected}</strong><ChevronDown size={15} aria-hidden="true" /></summary>
      <div className="truck-picker-menu">
        <label className="search-control"><Search size={16} aria-hidden="true" />
          <input type="search" placeholder="e.g. TRUCK_001" aria-label="Search truck IDs" value={query}
            onChange={event => setQuery(event.target.value)} />
        </label>
        {matches.length ? <ul aria-label="Available trucks">{matches.map(id => <li key={id}><Link to={vehiclePath(id)}
          aria-current={selected === id ? 'true' : undefined} onClick={close}>{id}</Link></li>)}</ul>
          : <Empty>No matching trucks.</Empty>}
      </div>
    </details>
  )
}

function TruckView({ conditions, active, select }) {
  return (
    <Panel title="Vehicle systems" extra={<small className="panel-note">Approximate locations</small>} className="vehicle-visual-panel">
      <div className="truck-stage" role="group" aria-label="Delivery truck with system hotspots">
        <img src={truckImage} width="1344" height="896" alt="Side view of an unbranded delivery truck, facing right" />
        {conditions.map(({ system, status }, index) => {
          const label = `${system.name} ${statusLabel[status]?.toLowerCase() ?? status.toLowerCase()}`
          const attention = ['WARNING', 'CRITICAL', 'FORECAST', 'STALE'].includes(status)
          return <div key={system.id} className={`truck-hotspot ${attention ? 'hotspot-attention' : ''}`}
            style={{ left: `${system.position[0]}%`, top: `${system.position[1]}%` }}>
            <button type="button" className={`truck-point ${statusTone(status)} ${active === system.id ? 'chosen' : ''}`}
              aria-label={label} aria-pressed={active === system.id} onClick={() => select(system.id)}>{index + 1}</button>
            {attention && (active === system.id || status === 'CRITICAL') && <span className={`hotspot-label ${statusTone(status)}`}>{label}</span>}
          </div>
        })}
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

function SystemEvidence({ asset, current, selectedField, thresholds, lastRecorded, formatTime }) {
  const { system, status } = current
  const warning = current.forecasts.find(item => item.sensor_field === selectedField || item.parameter === sensors[selectedField]?.name)
  const sensor = sensors[selectedField]
  const threshold = thresholds?.[selectedField]
  const evidence = (asset.fault_explanations || []).find(item => item.component === system.id
    && (item.sensor_field === selectedField || item.parameter === sensor?.name))
  const recommendations = (asset.maintenance_recommendations || [])
    .filter(item => item.component === system.id)
  const inspection = warning?.recommendation || recommendations.find(item => item.problem === sensor?.name)?.recommendation || (!selectedField ? recommendations[0]?.recommendation : null)
  const operatorNote = lastRecorded ? 'Confirm fresh telemetry before acting on this reading.'
    : status === 'NOT_ASSESSED' || status === 'UNKNOWN' ? 'Confirm this system with an inspection and appropriate diagnostic data.'
      : 'Continue monitoring this system.'
  return (
    <Panel title={system.name} extra={<Badge status={status} />} className="system-evidence">
      {sensor && (
        <div className="system-reading">
          <div><span>{lastRecorded ? 'Last recorded reading' : sensor.name}</span>
            <strong>{fmt(asset.telemetry?.[selectedField], 2)} <small>{sensor.unit}</small></strong>
          </div>
        </div>
      )}
      {sensor && threshold && (
        <div className="limit-row">
          {Number.isFinite(threshold.warning) && <span className="warning-limit">Warning {threshold.direction === 'low' ? '≤' : '≥'} {threshold.warning} {sensor.unit}</span>}
          {Number.isFinite(threshold.critical) && <span className="critical-limit">Critical {threshold.direction === 'low' ? '≤' : '≥'} {threshold.critical} {sensor.unit}</span>}
        </div>
      )}
      {lastRecorded && sensor && <div className="evidence-callout stale-note"><Clock3 size={19} aria-hidden="true" /><div><strong>Last seen {formatTime(Date.parse(asset.timestamp))}</strong><p>Check the feed before acting on this reading.</p></div></div>}
      {warning && <div className="evidence-callout forecast-note"><Crosshair size={19} aria-hidden="true" />
        <div><strong>Estimated crossing in {fmt(warning.remaining, 1)} s</strong><p>{warning.explanation}</p></div>
      </div>}
      {evidence && <div className={`evidence-callout observed-note ${evidence.severity === 'CRITICAL' ? 'critical-note' : ''}`}><CircleAlert size={19} aria-hidden="true" />
        <div><strong>{lastRecorded ? 'Last recorded threshold event' : 'Observed threshold event'}</strong><p>{evidence.explanation}</p></div>
      </div>}
      {(status === 'NOT_ASSESSED' || status === 'UNKNOWN') &&
        <p className="muted-copy">{status === 'NOT_ASSESSED' ? 'No scoring rule is configured for this system.' : 'The required readings are incomplete.'}</p>}
      <div className="inspection">
        <h3>Recommended inspection</h3><p>{inspection || operatorNote}</p>
        {system.id === 'cooling' && (warning || evidence) && <small>A coolant trend alone does not identify the failed part.</small>}
        <Link className="primary-button" to={servicePath(asset.asset_id, system.id)}><MapPin size={17} aria-hidden="true" />Find a garage<ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
    </Panel>
  )
}

function VehicleIncidents({ id, replayMode, replayAlerts, formatTime }) {
  const load = useCallback(signal => getApi(`/api/alerts?limit=15&asset_id=${encodeURIComponent(id)}`, signal), [id])
  const api = usePoll(load, !replayMode)
  const alerts = replayMode ? replayAlerts : api.data?.alerts
  const recent = groupIncidents((alerts || []).filter(event => event.asset_id === id)).slice(0, 3)
  return (
    <Panel title="Recent incidents" className="vehicle-incidents"
      extra={<Link className="text-link" to={`/alerts?truck=${encodeURIComponent(id)}`}>View all incidents<ArrowRight size={15} aria-hidden="true" /></Link>}>
      {!recent.length ? <Empty>{api.error ? 'Stored incidents are temporarily unavailable.'
        : alerts ? 'No incidents recorded for this truck.' : 'Loading incidents…'}</Empty>
        : <ul className="vehicle-incident-list">
          {recent.map(incident => {
            const latest = incident.records.at(-1)
            const status = latest.kind === 'forecast' ? 'FORECAST' : latest.severity || incident.priority
            return <li key={incident.id}><strong>{incident.parameter}</strong>
              <span>Last alert {formatTime(incident.lastTime)}</span><Badge status={status} /></li>
          })}
        </ul>}
    </Panel>
  )
}

export default function VehicleDetail({ vehicle, vehicles, readings, historyError, thresholds, formatTime, focusField, now, replayMode, replayAlerts, staleAfter }) {
  const { asset, freshness, forecasts } = vehicle
  const [params, setParams] = useSearchParams()
  const requestedField = params.get('sensor')
  const requested = systemForField(requestedField)?.id ?? params.get('system')
  const lastRecorded = freshness !== 'RECENT'
  const conditions = systems.map(system => {
    const component = asset.component_health?.[system.id]
    const issue = asset.detected_issues?.find(item => item.component === system.id && item.severity === component?.status)
      ?? asset.detected_issues?.find(item => item.component === system.id)
    const systemForecasts = forecasts.filter(item => item.component === system.id)
    const warning = systemForecasts[0]
    const measured = issue?.severity ?? component?.status ?? 'NOT_ASSESSED'
    const status = lastRecorded && measured !== 'NOT_ASSESSED' ? freshness
      : warning && !issue ? 'FORECAST' : measured
    return { system, issue, warning, forecasts: systemForecasts, status }
  })
  const strongest = conditions.find(item => item.status === 'CRITICAL') ?? conditions.find(item => item.status === 'WARNING')
    ?? conditions.find(item => item.warning)
  const active = conditions.find(item => item.system.id === requested) ?? strongest
    ?? conditions.find(item => item.system === systemForField(focusField)) ?? conditions[0]
  const legacyField = active.system.fields.find(field => sensors[field].name === active.issue?.parameter)
  const field = [requestedField, active.issue?.sensor_field, legacyField, active.warning?.sensor_field, focusField, ...active.system.fields]
    .find(value => active.system.fields.includes(value))
  const selectedIssue = asset.detected_issues?.find(item => item.component === active.system.id
    && (field ? item.sensor_field === field || item.parameter === sensors[field].name : true))
  const selectedForecast = active.forecasts.some(item => item.sensor_field === field || item.parameter === sensors[field]?.name)
  const sensorStatus = lastRecorded || !field || ['NOT_ASSESSED', 'UNKNOWN'].includes(active.status) ? active.status
    : selectedIssue?.severity ?? (selectedForecast ? 'FORECAST' : 'NORMAL')

  function select(system, sensor) {
    setParams(sensor ? { system, sensor } : { system }, { replace: true })
  }

  return (
    <>
      <div className="vehicle-top">
        <TruckPicker vehicles={vehicles} selected={asset.asset_id} />
        <div className="context-row">
          <Link className="text-link" to="/"><ArrowLeft size={16} aria-hidden="true" />Fleet overview</Link>
          <Link className="text-link" to={`/alerts?truck=${encodeURIComponent(asset.asset_id)}`}>Vehicle incidents<ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </div>
      <div className="vehicle-context panel">
        <div><span>{lastRecorded ? 'Last recorded health' : 'Vehicle health'}</span><strong>{fmt(asset.health_score, 0)} / 100</strong><Badge status={asset.risk_level} /></div>
        <div><span>Data freshness</span><Badge status={freshness} /><small>Last seen {formatTime(Date.parse(asset.timestamp))}</small></div>
        <div><span>Forecast</span>{vehicle.forecast ? <Badge status="FORECAST" /> : <strong>{lastRecorded ? 'Unavailable' : 'None active'}</strong>}
          {vehicle.forecast && <small>{vehicle.forecast.parameter}</small>}
        </div>
      </div>
      {lastRecorded && <p className="state-notice neutral-notice">This view shows the last received snapshot. Check the feed before using it for a maintenance decision.</p>}
      <div className="vehicle-workspace vehicle-change" key={asset.asset_id}>
        <TruckView conditions={conditions} active={active.system.id} select={select} />
        <SystemEvidence asset={asset} current={{ ...active, status: sensorStatus }} selectedField={field}
          thresholds={thresholds} formatTime={formatTime} lastRecorded={lastRecorded} />
      </div>
      <SensorHistory field={field} setField={next => select(systemForField(next).id, next)}
        readings={readings} threshold={thresholds?.[field]} formatTime={formatTime} now={now}
        gapMs={replayMode ? 1000 : staleAfter * 1000} error={historyError} />
      <VehicleIncidents id={asset.asset_id} replayMode={replayMode} replayAlerts={replayAlerts} formatTime={formatTime} />
      <details className="panel reading-details diagnostics">
        <summary>Diagnostics and experimental ML</summary>
        <p>{(asset.diagnostic_explanations || []).map(item => `${item.code} · ${item.description}`).join(' · ') || 'No diagnostic trouble code reported.'}</p>
        <Badge status={asset.ml_status} /><p>{asset.ml_explanation || 'ML output is unavailable for this vehicle.'}</p>
      </details>
    </>
  )
}
