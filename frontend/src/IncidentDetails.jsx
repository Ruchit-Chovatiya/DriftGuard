import { ArrowRight, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { fmt, sensors, servicePath, systemForField, systems, vehiclePath } from './fleet'
import { Badge } from './ui'

const readingLabel = { threshold: 'Confirmed threshold crossing', forecast: 'Forecast', data: 'Data check' }

function describeReading(record, fallbackUnit) {
  const unit = record.unit === 'C' ? '°C' : record.unit || fallbackUnit || ''
  return record.value == null ? 'Unavailable' : `${fmt(record.value, 2)} ${unit}`.trim()
}

export default function IncidentDetails({ incident, thresholds, formatTime }) {
  const field = incident.field || Object.keys(sensors).find(key => sensors[key].name === incident.parameter)
  const system = systems.find(item => item.id === incident.component) ?? systemForField(field)
  const first = incident.records[0]
  const latest = incident.records.at(-1)
  const threshold = thresholds?.[field]
  const limit = latest.threshold ?? (latest.kind === 'threshold'
    ? latest.severity === 'CRITICAL' ? threshold?.critical : threshold?.warning : null)
  const unit = latest.unit === 'C' ? '°C' : latest.unit || sensors[field]?.unit || ''
  const firstCrossing = incident.records.find(record => record.kind === 'threshold')
  const firstCritical = incident.records.find(record => record.severity === 'CRITICAL')
  const timeline = [...new Set([first, firstCrossing, firstCritical, latest].filter(Boolean))]
    .sort((a, b) => Date.parse(a.event.timestamp) - Date.parse(b.event.timestamp))
  const fallbackExplanation = latest.kind === 'forecast'
    ? 'The recent trend projects a crossing of the warning threshold.'
    : latest.kind === 'threshold' ? 'A sensor reading met a configured rule.' : 'Incoming telemetry needs review.'

  return (
    <div className="incident-body">
      <dl className="incident-facts">
        <div><dt>Truck</dt><dd>{incident.assetId}</dd></div>
        <div><dt>Affected system</dt><dd>{system?.name || 'Telemetry'}</dd></div>
        <div><dt>Status</dt><dd><Badge status={incident.status} /></dd></div>
        <div><dt>Priority</dt><dd><Badge status={incident.priority} /></dd></div>
        <div><dt>First alert reading</dt><dd>{describeReading(first, unit)}</dd><small>{formatTime(incident.firstTime)}</small></div>
        <div><dt>Latest alert reading</dt><dd>{describeReading(latest, unit)}</dd><small>{formatTime(incident.lastTime)}</small></div>
        <div><dt>Configured threshold</dt><dd>{limit == null ? 'Unavailable' : `${fmt(limit, 2)} ${unit}`.trim()}</dd>
          {limit != null && <small>{latest.severity === 'CRITICAL' ? 'Critical' : 'Warning'} limit</small>}</div>
        <div><dt>Latest evidence</dt><dd>{readingLabel[latest.kind]}</dd></div>
      </dl>
      <div className="incident-evidence">
        <div><h3>Why it was flagged</h3><p>{latest.explanation || fallbackExplanation}</p></div>
        <div><h3>Recommended inspection</h3><p>{latest.recommendation || 'Review the sensor and its connection, then confirm the reading with a fresh sample.'}</p></div>
      </div>
      <h3 className="incident-timeline-title">Event timeline</h3>
      <ol className="incident-timeline">
        {timeline.map(record => <li key={`${record.event.timestamp}-${record.kind}`}>
          <strong>{formatTime(Date.parse(record.event.timestamp))}</strong>
          <span>{record === first ? `First alert · ${readingLabel[record.kind]}` : record === firstCrossing ? readingLabel.threshold
            : record === firstCritical ? 'Critical threshold crossing' : 'Latest alert reading'} · {describeReading(record, unit)}</span>
        </li>)}
      </ol>
      <div className="incident-actions">
        <Link className="secondary-button" to={vehiclePath(incident.assetId, system?.id, field)}>
          {field ? 'Inspect sensor' : 'Inspect vehicle'}<ArrowRight size={16} aria-hidden="true" />
        </Link>
        <Link className="primary-button" to={servicePath(incident.assetId, system?.id)}><MapPin size={16} aria-hidden="true" />Find a garage</Link>
      </div>
      {incident.records.length > 1 && <details className="reading-details incident-readings">
        <summary>All incident readings ({incident.records.length})</summary>
        <ol>{incident.records.toReversed().map(record => (
          <li key={record.event.event_id || record.event.timestamp}><strong>{formatTime(Date.parse(record.event.timestamp))}</strong>
            <span>{readingLabel[record.kind]} · {describeReading(record, unit)}</span></li>
        ))}</ol>
      </details>}
    </div>
  )
}
