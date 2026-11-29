import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ChevronRight, CircleAlert, Radio, Search, Truck } from 'lucide-react'
import { attentionReason, fmt, vehiclePath } from './fleet'
import { Badge, Empty, Panel } from './ui'

export default function FleetOverview({ vehicles, formatTime, loading }) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const visible = vehicles.filter(item => {
    const { asset, rank } = item
    const reason = attentionReason(item, formatTime)
    return `${asset.asset_id} ${asset.make_model ?? ''} ${reason.text} ${reason.status} ${rank === 5 ? 'normal' : 'attention'}`.toLowerCase().includes(query)
  })
  const counts = [
    { label: 'Fleet size', value: vehicles.length, icon: Truck, color: 'blue' },
    { label: 'Need attention', value: vehicles.filter(item => item.rank < 5).length, icon: CircleAlert, color: 'amber' },
    { label: 'Normal and recent', value: vehicles.filter(item => item.rank === 5).length, icon: Activity, color: 'green' },
    { label: 'Stale feeds', value: vehicles.filter(item => item.freshness === 'STALE').length, icon: Radio, color: 'slate' },
  ]

  return (
    <>
      <div className="fleet-summary" aria-label="Fleet summary">
        {counts.map(({ label, value, icon: Icon, color }) => (
          <div className="summary-card" key={label}>
            <span className={`summary-icon ${color}`}><Icon size={20} aria-hidden="true" /></span>
            <div><span>{label}</span><strong>{loading ? '—' : value}</strong></div>
          </div>
        ))}
      </div>
      <Panel title="Fleet vehicles" extra={
        <label className="search-control"><Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Search trucks" placeholder="Search trucks" value={search} onChange={event => setSearch(event.target.value)} />
        </label>
      }>
        <p className="panel-note fleet-order">Sorted by current condition, with trucks needing attention first.</p>
        <div className="fleet-columns" aria-hidden="true"><span>Vehicle</span><span>Health</span><span>Attention</span><span /></div>
        <ul className="fleet-list">
          {visible.map(item => {
            const { asset, freshness } = item
            const { status, text } = attentionReason(item, formatTime)
            return (
              <li key={asset.asset_id}>
                <Link className="fleet-row" to={vehiclePath(asset.asset_id)}>
                  <span className="fleet-vehicle"><span className="vehicle-icon"><Truck size={19} aria-hidden="true" /></span>
                    <span><strong>{asset.asset_id}</strong><small>{asset.make_model || 'Delivery vehicle'}</small></span>
                  </span>
                  <span className="fleet-health"><strong>{fmt(asset.health_score, 0)}<small> / 100</small></strong>{freshness !== 'RECENT' && <small>Last recorded</small>}</span>
                  <span className="fleet-reason"><Badge status={status} /><small>{text}</small></span>
                  <ChevronRight className="row-arrow" size={18} aria-hidden="true" />
                </Link>
              </li>
            )
          })}
        </ul>
        {!visible.length && <Empty>{loading ? 'Loading fleet telemetry…' : query ? 'No trucks match your search.' : 'No vehicle readings are available.'}</Empty>}
      </Panel>
    </>
  )
}
