import { useCallback, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, ListFilter } from 'lucide-react'
import { fmt, systemForField, vehiclePath } from './fleet'
import { groupIncidents, priorityOrder } from './incidents'
import { getApi, usePoll } from './telemetryApi'
import { Badge, Empty, Panel } from './ui'

function incidentStatus(incident, vehicle) {
  if (!vehicle || vehicle.freshness !== 'RECENT') return 'UNCONFIRMED'
  const matches = item => (incident.field && item.sensor_field === incident.field)
    || item.parameter === incident.parameter
  return vehicle.forecasts.some(matches) || vehicle.asset.detected_issues?.some(matches)
    || (incident.parameter === 'Data quality' && vehicle.asset.recommendation_priority === 'CHECK DATA') ? 'OPEN' : 'RESOLVED'
}

function matchingSystem(incident) {
  return incident.component || systemForField(incident.field)?.id
}

export default function AlertsPage({ replayMode, replayAlerts, vehicles, formatTime }) {
  const [params, setParams] = useSearchParams()
  const truck = params.get('truck') || ''
  const statusFilter = params.get('status') || 'ALL'
  const [cursors, setCursors] = useState([])
  const cursor = cursors.at(-1)
  const load = useCallback(signal => {
    const query = new URLSearchParams({ limit: 30 })
    if (truck) query.set('asset_id', truck)
    if (cursor) query.set('cursor', cursor)
    return getApi(`/api/alerts?${query}`, signal)
  }, [truck, cursor])
  const api = usePoll(load, !replayMode)
  const raw = replayMode ? replayAlerts : api.data?.alerts
  const grouped = useMemo(() => groupIncidents(raw || []), [raw])
  const activeSignals = new Set()
  const statusRank = { OPEN: 0, UNCONFIRMED: 1, RESOLVED: 2 }
  const incidents = grouped.flatMap(incident => {
    if (truck && truck !== incident.assetId) return []
    const vehicle = vehicles.find(item => item.asset.asset_id === incident.assetId)
    const signal = `${incident.assetId}:${incident.parameter}`
    const status = activeSignals.has(signal) ? 'RESOLVED' : incidentStatus(incident, vehicle)
    activeSignals.add(signal)
    return statusFilter === 'ALL' || status === statusFilter ? [{ ...incident, status }] : []
  }).sort((a, b) => statusRank[a.status] - statusRank[b.status]
    || (priorityOrder[b.priority] ?? -1) - (priorityOrder[a.priority] ?? -1)
    || b.lastTime - a.lastTime)

  function changeFilter(key, value) {
    const next = new URLSearchParams(params)
    if (value && value !== 'ALL') next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
    setCursors([])
  }

  return (
    <Panel title="Maintenance incidents" extra={<span className="panel-note">{incidents.length} shown</span>}>
      <div className="incident-filters">
        <ListFilter size={18} aria-hidden="true" />
        <label className="field-label">Truck<select aria-label="Truck" value={truck} onChange={event => changeFilter('truck', event.target.value)}>
          <option value="">All trucks</option>
          {truck && !vehicles.some(item => item.asset.asset_id === truck) && <option value={truck}>{truck}</option>}
          {vehicles.map(({ asset }) => <option key={asset.asset_id} value={asset.asset_id}>{asset.asset_id}</option>)}
        </select></label>
        <label className="field-label">Status<select aria-label="Status" value={statusFilter} onChange={event => changeFilter('status', event.target.value)}>
          <option value="ALL">All statuses</option><option value="OPEN">Open</option><option value="RESOLVED">Resolved</option><option value="UNCONFIRMED">Unconfirmed</option>
        </select></label>
      </div>
      {!replayMode && api.error && <p role="alert" className="state-notice">{api.error}</p>}
      {!replayMode && <p className="panel-note">Stored events are grouped within each page. Unconfirmed means fresh telemetry is unavailable.</p>}
      {!incidents.length && <Empty>{!replayMode && !api.data && !api.error ? 'Loading incidents…' : 'No incidents match these filters at this time.'}</Empty>}
      <div className="incident-list">
        {incidents.map(incident => (
          <details className="incident" key={incident.id}>
            <summary>
              <span className="incident-title"><strong>{incident.parameter}</strong>
                <small>{incident.assetId} · {formatTime(incident.firstTime)}–{formatTime(incident.lastTime)}</small>
              </span>
              <Badge status={incident.priority} /><Badge status={incident.status} />
              <span className="sample-count">{incident.records.length} readings</span>
            </summary>
            <div className="incident-body">
              <Link className="text-link" to={vehiclePath(incident.assetId, matchingSystem(incident))}>Inspect vehicle<ArrowRight size={16} aria-hidden="true" /></Link>
              <ol>
                {incident.records.toReversed().map(({ event, kind, value, unit }) => (
                  <li key={event.event_id || event.timestamp}><strong>{formatTime(Date.parse(event.timestamp))}</strong>
                    <span>{kind === 'threshold' ? 'Threshold event' : kind === 'forecast' ? 'Forecast' : 'Data check'}
                      {value != null && ` · ${fmt(value, 2)} ${unit === 'C' ? '°C' : unit || ''}`}</span>
                  </li>
                ))}
              </ol>
            </div>
          </details>
        ))}
      </div>
      {!replayMode && (cursors.length > 0 || api.data?.next_cursor) &&
        <div className="pagination">
          <button className="secondary-button" type="button" disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>Newer events</button>
          <span>Page {cursors.length + 1}</span>
          <button className="secondary-button" type="button" disabled={!api.data?.next_cursor} onClick={() => setCursors([...cursors, api.data.next_cursor])}>Older events</button>
        </div>
      }
    </Panel>
  )
}
