import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, AlertTriangle, ArrowUpRight, Bell, CarFront, ChartNoAxesCombined, ChevronRight, Clock, Cpu, LayoutDashboard, Radio, ShieldCheck, Truck } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useFleetReplay } from './replay'
import { groupIncidents } from './incidents'
import './App.css'

const API = (import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '')).replace(/\/+$/, '')
const REPLAY_MODE = !API
const POLL_MS = 2000
const ALERT_PAGE_SIZE = 30
const tone = (status) => ({ CRITICAL: 'red', URGENT: 'red', WARNING: 'amber', HIGH: 'amber', EARLY_WARNING: 'amber', NORMAL: 'green', ROUTINE: 'green', RECENT: 'green', ONLINE: 'green', OFFLINE: 'red', STALE: 'amber' }[status] || 'muted')
const fmt = (v, digits = 1) => v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString(undefined, { maximumFractionDigits: digits })
const clock = (v) => { const date = new Date(v ?? NaN); return Number.isFinite(date.getTime()) ? date.toLocaleTimeString() : '—' }
const label = (v) => String(v ?? 'UNKNOWN').replaceAll('_', ' ')
const sensors = [
  { key: 'engine_coolant_temp_c', name: 'Coolant temperature', unit: '°C', color: '#39d8ff' },
  { key: 'engine_engine_temp_c', name: 'Engine temperature', unit: '°C', color: '#39d8ff' },
  { key: 'engine_oil_pressure_psi', name: 'Oil pressure', unit: 'PSI', color: '#a78bfa' },
  { key: 'cooling_coolant_level_pct', name: 'Coolant level', unit: '%', color: '#2dd4bf' },
  { key: 'electrical_battery_voltage', name: 'Battery voltage', unit: 'V', color: '#fbbf24' },
  { key: 'transmission_transmission_temp_c', name: 'Transmission temperature', unit: '°C', color: '#fb7185' },
  { key: 'vibration_magnitude', name: 'Vibration magnitude', unit: '', color: '#93c5fd' },
]
async function get(path, signal) {
  const response = await fetch(`${API}${path}`, { signal, cache: 'no-store' })
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  return response.json()
}
async function loadApiFleet(signal) {
  const [overview, vehicles, warnings] = await Promise.all([
    get('/api/overview', signal),
    get('/api/vehicles', signal),
    get('/api/early-warnings', signal),
  ])
  return { overview, vehicles: vehicles.vehicles || [], warnings: warnings.warnings || [] }
}

const EMPTY_REQUEST = { data: null, error: '', updated: null }

function usePoll(load) {
  const [state, setState] = useState(EMPTY_REQUEST)
  useEffect(() => {
    if (REPLAY_MODE) return
    let stopped = false, timer, controller
    async function run() {
      controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 8000)
      try {
        const data = await load(controller.signal)
        if (!stopped) setState({ load, data, error: '', updated: Date.now() })
      } catch (e) {
        if (!stopped) setState(old => ({ ...(old.load === load ? old : EMPTY_REQUEST), load, error: e.name === 'AbortError' ? 'API request timed out' : e.message }))
      } finally {
        clearTimeout(timeout)
        if (!stopped) timer = setTimeout(run, POLL_MS)
      }
    }
    run()
    return () => { stopped = true; clearTimeout(timer); controller?.abort() }
  }, [load])
  return state.load === load ? state : EMPTY_REQUEST
}
function Badge({ value }) { return <span className={`badge ${tone(value)}`}><i />{label(value)}</span> }
function Panel({ title, icon: Icon, children, id, extra }) {
  return <section id={id} className="panel"><div className="panel-head"><div><h2>{Icon && <Icon size={19} />}{title}</h2></div>{extra}</div>{children}</section>
}
function Empty({ children }) { return <div className="empty">{children}</div> }
function Stat({ title, value, note, icon: Icon, color }) {
  return <div className={`stat ${color || ''}`}><div className="stat-icon"><Icon size={20}/></div><div className="stat-name">{title}</div><strong>{value}</strong><div className="subtle">{note}</div></div>
}
function TruckDiagram({ components, selected, onSelect }) {
  const areas = [ ['engine', 255, 94], ['cooling', 287, 83], ['electrical', 214, 114], ['transmission', 181, 115], ['brakes', 68, 142], ['tyres', 266, 142], ['intake', 247, 59], ['vibration', 128, 105] ]
  return <div className="truck-visual"><svg viewBox="0 0 340 185" role="group" aria-label="Schematic truck with component locations"><defs><linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#253b51"/><stop offset="1" stopColor="#101b2a"/></linearGradient></defs><path d="M20 128H320M20 162H320" stroke="#23374a" strokeDasharray="4 5"/><rect x="24" y="43" width="190" height="83" rx="7" fill="url(#body)" stroke="#536b81"/><path d="M220 126V48H277L309 81V126Z" fill="url(#body)" stroke="#536b81" strokeLinejoin="round"/><path d="M231 58H273L293 83H231Z" fill="#102638" stroke="#50788b"/><path d="M30 126H310V139H30Z" fill="#25384a" stroke="#536b81"/>{[68,108,266].map(x=><g key={x}><circle cx={x} cy="143" r="18" fill="#0a101b" stroke="#526679" strokeWidth="4"/><circle cx={x} cy="143" r="7" fill="#334c61"/></g>)}{areas.map(([name,x,y])=><g key={name} className={`hotspot ${tone(components[name]?.status)} ${selected === name ? 'chosen' : ''}`} role="button" tabIndex={0} aria-label={`Inspect ${name}`} onClick={()=>onSelect(name)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(name)}}}><title>{name}: {label(components[name]?.status)}</title><circle cx={x} cy={y} r="11" className="halo"/><circle cx={x} cy={y} r="5" className="core"/></g>)}</svg><span className="subtle">Illustrative component layout · select a hotspot or card</span></div>
}
function ReplayControls({ replay, onSeek, onMarker }) {
  const end = replay.frames.length - 1
  const { assetId, forecastSecond, crossingSecond } = replay.comparison
  const markers = [
    { second: forecastSecond, asset: assetId, name: 'First coolant forecast' },
    { second: crossingSecond, asset: assetId, name: 'Coolant threshold crossing' },
    { second: replay.dropout.staleSecond, asset: replay.dropout.asset, name: 'Feed becomes stale' },
  ]

  return (
    <section className="panel replay-controls" aria-label="Replay controls">
      <div className="playback-row">
        <div className="replay-buttons">
          <button type="button" onClick={replay.finished ? () => { onSeek(0); replay.togglePlayback() } : replay.togglePlayback}>
            {replay.playing ? 'Pause' : 'Play'}
          </button>
          <button type="button" onClick={() => onSeek(0)}>Restart</button>
        </div>
        <label className="speed-control">
          Speed
          <select value={replay.speed} onChange={event => replay.setSpeed(Number(event.target.value))}>
            {[0.5, 1, 2, 4].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
          </select>
        </label>
        <span className="replay-clock">{replay.step}s / {end}s</span>
      </div>
      <div className="timeline">
        <label htmlFor="replay-timeline">Replay timeline</label>
        <input id="replay-timeline" type="range" min="0" max={end} step="1" value={replay.step}
          aria-valuetext={`${replay.step} of ${end} seconds`} onChange={event => onSeek(Number(event.target.value))} />
      </div>
      <div className="timeline-markers" aria-label="Replay milestones">
        {markers.map(marker => (
          <button type="button" key={marker.name}
            aria-current={replay.step === marker.second ? 'time' : undefined}
            onClick={() => onMarker(marker)}>
            <strong>{marker.second}s</strong> {marker.name}
          </button>
        ))}
      </div>
      {replay.step >= crossingSecond && (
        <p className="replay-result">
          {assetId} crossed {replay.comparison.threshold} °C at {crossingSecond}s,
          {' '}{crossingSecond - forecastSecond}s after its first forecast.
        </p>
      )}
    </section>
  )
}

function readingUnit(unit) {
  return unit === 'C' ? '°C' : unit
}

function SensorHistory({ asset, graph, historyError, sensor, setSensor, threshold, formatTime }) {
  const active = sensors.find(item => item.key === sensor)
  const values = graph.flatMap(reading => reading.value === null ? [] : [reading.value])
  const hasData = values.length > 0
  if (threshold) values.push(threshold.warning, threshold.critical)
  const low = Math.min(...values)
  const high = Math.max(...values)
  const padding = Math.max((high - low) * 0.12, 0.1)
  return (
    <Panel id="analytics" title={asset ? `${asset.asset_id} sensor history` : 'Sensor history'} icon={Activity}>
      <div className="chart-toolbar">
        <label>
          Sensor
          <select value={sensor} onChange={event => setSensor(event.target.value)}>
            {sensors.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}
          </select>
        </label>
        <div className="current-reading">
          <strong>{fmt(asset?.telemetry?.[sensor], 2)}</strong> {active.unit}
          <span className="subtle">Latest reading</span>
        </div>
      </div>
      {historyError && <div className="notice error">History API: {historyError}</div>}
      <div className="chart-title">{active.name}{active.unit && ` (${active.unit})`}</div>
      {threshold && (
        <div className="threshold-legend">
          <span className="amber">Warning {threshold.direction === 'low' ? '≤' : '≥'} {threshold.warning} {active.unit}</span>
          <span className="red">Critical {threshold.direction === 'low' ? '≤' : '≥'} {threshold.critical} {active.unit}</span>
        </div>
      )}
      {hasData ? (
        <>
          <div className="chart" role="group" aria-label={`${active.name} chart`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart accessibilityLayer data={graph} margin={{ top: 14, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid stroke="#243549" strokeDasharray="4 4" vertical={false} />
                <XAxis dataKey="time" type="number"
                  domain={graph.length === 1 ? [graph[0].time, graph[0].time + 1000] : ['dataMin', 'dataMax']}
                  ticks={graph.length === 1 ? [graph[0].time] : undefined} tickFormatter={formatTime}
                  stroke="#8ba0b7" fontSize={11} minTickGap={22} />
                <YAxis domain={[low - padding, high + padding]} tickFormatter={value => fmt(value, 1)} allowDataOverflow
                  stroke="#8ba0b7" fontSize={11} width={40} />
                <Tooltip labelFormatter={formatTime} formatter={value => [`${fmt(value, 2)} ${active.unit}`.trim(), active.name]}
                  contentStyle={{ background: '#101b29', border: '1px solid #34465d', borderRadius: 10, color: '#e5edf7' }}
                  itemStyle={{ color: '#e5edf7' }} />
                {threshold && <ReferenceLine y={threshold.warning} stroke="#fbbf24" strokeDasharray="5 4"
                  label={{ value: 'Warning', fill: '#fbbf24', position: 'insideTopLeft', fontSize: 11 }} />}
                {threshold && <ReferenceLine y={threshold.critical} stroke="#fb7185" strokeDasharray="2 4"
                  label={{ value: 'Critical', fill: '#fb7185', position: 'insideTopLeft', fontSize: 11 }} />}
                <Line type="linear" dataKey="value" stroke={active.color} strokeWidth={2.5} dot={graph.length < 10}
                  isAnimationActive={false} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <details className="reading-details">
            <summary>Chart readings ({graph.length})</summary>
            <div className="reading-table">
              <table>
                <thead><tr><th scope="col">Time</th><th scope="col">{active.name}{active.unit && ` (${active.unit})`}</th></tr></thead>
                <tbody>{[...graph].reverse().map((row, index) => (
                  <tr key={`${row.time}-${index}`}><td>{formatTime(row.time)}</td><td>{fmt(row.value, 2)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </details>
        </>
      ) : <Empty>No valid sensor history for this selection yet.</Empty>}
    </Panel>
  )
}

function VehicleEvidence({ asset, forecast, dataStatus, formatTime }) {
  const issues = asset.fault_explanations || []
  const recommendations = asset.maintenance_recommendations || []
  const diagnostics = asset.diagnostic_explanations || []
  return (
    <Panel title="Evidence and inspection" icon={Cpu}>
      <div className="vehicle-states">
        <div><span>Health · {fmt(asset.health_score, 0)}/100</span><Badge value={asset.risk_level} /></div>
        <div><span>Data freshness</span><Badge value={dataStatus} /></div>
        <div><span>Forecast</span><Badge value={forecast ? 'EARLY_WARNING' : dataStatus === 'RECENT' ? 'NONE_ACTIVE' : 'UNAVAILABLE'} /></div>
      </div>
      <p className="last-seen">Last seen <strong>{formatTime(Date.parse(asset.timestamp))}</strong></p>
      <h3>Recommended inspection</h3>
      {recommendations.length ? recommendations.map(({ recommendation }, index) => (
        <div className="action" key={index}><ArrowUpRight size={16} /><span>{recommendation}</span></div>
      )) : <Empty>No inspection recommended for this reading.</Empty>}
      {forecast && issues.length === 0 && <p className="evidence forecast-evidence">{forecast.explanation}</p>}
      <h3>Sensor evidence</h3>
      {issues.length ? issues.map((issue, index) => (
        <div className="evidence" key={index}><Badge value={issue.severity} /><p>{issue.explanation}</p></div>
      )) : <Empty>No configured sensor threshold crossed.</Empty>}
      <details className="reading-details">
        <summary>Diagnostics and experimental ML</summary>
        <div className="chips">
          {diagnostics.map(item => <span key={item.code}>{item.code} · {item.description}</span>)}
          {!diagnostics.length && <span>No diagnostic trouble code reported</span>}
        </div>
        <div className="evidence"><Badge value={asset.ml_status} /><p>{asset.ml_explanation || 'ML result unavailable.'}</p><small>{label(asset.ml_reliability)}</small></div>
      </details>
    </Panel>
  )
}

function MaintenanceAlerts({ replayAlerts, formatTime, filter, setFilter, cursors, setCursors }) {
  const cursor = cursors.at(-1)
  const load = useCallback(signal => {
    const query = new URLSearchParams({ limit: ALERT_PAGE_SIZE })
    if (filter !== 'ALL') query.set('priority', filter)
    if (cursor) query.set('cursor', cursor)
    return get(`/api/alerts?${query}`, signal)
  }, [filter, cursor])
  const api = usePoll(load)
  const source = REPLAY_MODE ? replayAlerts : api.data?.alerts
  const grouped = useMemo(() => groupIncidents(source || []), [source])
  let incidents = grouped
  let nextCursor = api.data?.next_cursor
  if (REPLAY_MODE) {
    const matching = grouped.filter(incident => filter === 'ALL' || incident.records.some(row => row.event.priority === filter))
    const start = cursor ? matching.findIndex(incident => incident.id === cursor) + 1 : 0
    incidents = matching.slice(start, start + ALERT_PAGE_SIZE)
    nextCursor = matching.length > start + ALERT_PAGE_SIZE ? incidents.at(-1).id : null
  }

  return (
    <Panel id="alerts" title="Maintenance incidents" icon={Bell} extra={
      <select value={filter} aria-label="Alert priority" onChange={event => {
        setFilter(event.target.value)
        setCursors([])
      }}>
        <option value="ALL">All priorities</option><option>URGENT</option><option>HIGH</option><option>CHECK DATA</option>
      </select>
    }>
      {api.error && <div className="notice error" role="alert">Could not load maintenance alerts: {api.error}</div>}
      {!REPLAY_MODE && <p className="subtle">Incidents group matching events within this page.</p>}
      {incidents.map(incident => (
        <details className="incident" key={incident.id}>
          <summary>
            <span><strong>{incident.assetId} · {incident.parameter}</strong>
              <small>{formatTime(incident.firstTime)}–{formatTime(incident.lastTime)} · {incident.records.length} alert {incident.records.length === 1 ? 'reading' : 'readings'}</small>
            </span>
            <Badge value={incident.priority} />
          </summary>
          <ol>
            {incident.records.map(({ event, kind, value, unit }) => (
              <li key={event.event_id || event.timestamp}>
                <strong>{formatTime(Date.parse(event.timestamp))} · {kind === 'threshold' ? 'Threshold event' : kind === 'forecast' ? 'Forecast' : 'Data check'}</strong>
                {value != null && <span> · {fmt(value, 2)} {readingUnit(unit)}</span>}
                <small>{event.event_id}</small>
              </li>
            ))}
          </ol>
        </details>
      ))}
      {!incidents.length && !api.error && (
        <Empty>{!REPLAY_MODE && !api.data ? 'Loading maintenance incidents.' : 'No matching maintenance incidents.'}</Empty>
      )}
      {(cursors.length > 0 || nextCursor) && (
        <nav className="alert-pagination" aria-label="Alert pages">
          <button type="button" disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>Newer alerts</button>
          <span>Page {cursors.length + 1}</span>
          <button type="button" disabled={!nextCursor} onClick={() => setCursors([...cursors, nextCursor])}>Older alerts</button>
        </nav>
      )}
    </Panel>
  )
}

const nav = [
  { name: 'Fleet overview', id: 'overview', icon: LayoutDashboard },
  { name: 'Fleet triage', id: 'vehicles', icon: Truck },
  { name: 'Sensor history', id: 'analytics', icon: ChartNoAxesCombined },
  { name: 'Maintenance incidents', id: 'alerts', icon: Bell },
  { name: 'Predictive warnings', id: 'predictions', icon: Cpu },
]

function healthRank(vehicle, dataStatus, forecast) {
  if (vehicle.risk_level === 'CRITICAL') return 0
  if (vehicle.risk_level === 'WARNING') return 1
  if (dataStatus !== 'RECENT') return 2
  if (forecast) return 3
  if (vehicle.risk_level !== 'NORMAL') return 4
  return 5
}

export default function App() {
  const replay = useFleetReplay(REPLAY_MODE)
  const apiFleet = usePoll(loadApiFleet)
  const fleet = REPLAY_MODE ? replay : apiFleet
  const [selected, setSelected] = useState('TRUCK_001')
  const [sensor, setSensor] = useState(sensors[0].key)
  const [component, setComponent] = useState('engine')
  const [filter, setFilter] = useState('ALL')
  const [alertCursors, setAlertCursors] = useState([])
  const [wallClock, setWallClock] = useState(Date.now)

  useEffect(() => {
    if (REPLAY_MODE) return
    const timer = setInterval(() => setWallClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const start = Date.parse(replay.frames?.[0]?.timestamp)
  const now = REPLAY_MODE ? Date.parse(replay.frames?.[replay.step]?.timestamp) : wallClock
  const formatTime = time => REPLAY_MODE ? `T+${Math.round((time - start) / 1000)}s` : clock(time)
  const overview = fleet.data?.overview
  const staleAfter = replay.staleAfterSeconds ?? overview?.stale_after_seconds ?? 15
  const dataStatus = vehicle => {
    if (fleet.error) return 'OFFLINE'
    if (vehicle.data_status === 'RECENT' && now - Date.parse(vehicle.timestamp) > staleAfter * 1000) return 'STALE'
    return vehicle.data_status
  }

  const warnings = (fleet.error ? [] : fleet.data?.warnings || [])
    .map(warning => {
      const age = Math.max(0, (now - Date.parse(warning.timestamp)) / 1000)
      return { ...warning, age, remaining: Number(warning.estimated_seconds_to_warning) - age }
    })
    .filter(warning => Number.isFinite(warning.remaining) && warning.remaining > 0 && warning.age <= staleAfter)
    .sort((a, b) => a.remaining - b.remaining)
  const assets = fleet.data?.vehicles || []
  const vehicle = assets.find(item => item.asset_id === selected) || assets[0]
  const id = vehicle?.asset_id || ''
  const forecast = warnings.find(warning => warning.asset_id === id)
  const loadHistory = useCallback(async signal => id
    ? { id, ...await get(`/api/vehicles/${encodeURIComponent(id)}/history?limit=100`, signal) }
    : { id, history: [] }, [id])
  const history = usePoll(loadHistory)
  const readings = REPLAY_MODE ? replay.data?.histories.get(id) : history.data?.id === id ? history.data.history : []
  const graph = (readings || []).flatMap(event => {
    const time = Date.parse(event.timestamp)
    const value = event.telemetry?.[sensor] == null ? null : Number(event.telemetry[sensor])
    return Number.isFinite(time) ? [{ time, value: Number.isFinite(value) ? value : null }] : []
  })
  const forecastAssets = new Set(warnings.map(warning => warning.asset_id))
  const ranked = assets.map(item => ({
    item, rank: healthRank(item, dataStatus(item), forecastAssets.has(item.asset_id)),
  }))
  const vehicles = ranked.toSorted((a, b) => a.rank - b.rank || a.item.asset_id.localeCompare(b.item.asset_id))
    .map(entry => entry.item)
  const thresholds = replay.thresholds ?? overview?.sensor_thresholds
  const components = vehicle?.component_health || {}
  const freshCount = vehicles.filter(item => dataStatus(item) === 'RECENT').length
  const attention = ranked.filter(entry => entry.rank < 5).length

  function selectAsset(assetId) {
    setSelected(assetId)
    setComponent('engine')
    const item = vehicles.find(entry => entry.asset_id === assetId)
    const preferred = replay.focusSensors?.[assetId] ?? item?.detected_issues?.[0]?.sensor_field
      ?? warnings.find(warning => warning.asset_id === assetId)?.sensor_field
    setSensor(sensors.some(entry => entry.key === preferred) ? preferred : sensors[0].key)
  }

  function seek(step) {
    setAlertCursors([])
    replay.seek(step)
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><ShieldCheck size={25} /></div><div>DriftGuard<span> AI</span><small>FLEET INTELLIGENCE</small></div></div>
        <nav aria-label="Dashboard sections">{nav.map(({ name, id, icon: Icon }) => (
          <a key={id} href={`#${id}`} aria-label={name}><Icon size={18} /><span>{name}</span><ChevronRight size={14} className="nav-arrow" /></a>
        ))}</nav>
        <div className="side-bottom"><div className="side-card"><Radio size={18} />
          <strong>{REPLAY_MODE ? 'Synthetic fleet replay' : 'Telemetry API'}</strong>
          <span>{REPLAY_MODE ? 'Generated telemetry and DriftGuard scoring' : 'Scored events → SQLite → API'}</span>
        </div></div>
      </aside>
      <main>
        <header className="topbar" id="overview">
          <div><h1>Fleet maintenance</h1><p className="subtle">Triage vehicle faults, forecast alerts, and interrupted feeds.</p></div>
          <div className="connection">
            {REPLAY_MODE ? <div><strong>Synthetic replay</strong><small>{replay.error ? 'Replay unavailable' : replay.finished ? 'Complete' : replay.playing ? 'Playing' : replay.frames ? 'Paused' : 'Loading replay'}</small></div>
              : <Badge value={fleet.error ? 'OFFLINE' : fleet.data ? 'ONLINE' : 'CONNECTING'} />}
          </div>
        </header>
        {fleet.error && <div className="notice error" role="alert"><AlertTriangle size={18} />
          <span>{REPLAY_MODE ? fleet.error : `API connection failed: ${fleet.error}. ${fleet.data ? 'Showing the last received snapshot.' : 'Start the configured FastAPI service.'}`}</span>
        </div>}
        {REPLAY_MODE && replay.frames && <ReplayControls replay={replay} onSeek={seek}
          onMarker={marker => { selectAsset(marker.asset); seek(marker.second) }} />}
        <div className="stats" aria-label="Fleet totals">
          <Stat title="Needs attention" value={fmt(overview ? attention : null, 0)} note="Health, freshness, or forecast" icon={AlertTriangle} color="amber" />
          <Stat title="Recent feeds" value={overview ? `${freshCount} / ${vehicles.length}` : '—'} note={`Stale after ${staleAfter}s without a reading`} icon={Radio} color="green" />
          <Stat title="Scored readings" value={fmt(overview?.total_health_records, 0)} note="Through the current time" icon={Activity} />
          <Stat title="Alert events" value={fmt(overview?.total_alert_events, 0)} note="Individual stored events" icon={Bell} />
        </div>
        <Panel id="vehicles" title="Fleet triage" icon={Truck}>
          <div className={`vehicle-grid triage-grid${REPLAY_MODE ? " replay-triage" : ""}`}>
            {vehicles.map(item => {
              const status = dataStatus(item)
              const hasForecast = forecastAssets.has(item.asset_id)
              return (
                <button type="button" key={item.asset_id} className={`vehicle-card ${id === item.asset_id ? 'active' : ''}`}
                  aria-pressed={id === item.asset_id} onClick={() => selectAsset(item.asset_id)}>
                  <div className="vehicle-top"><strong>{item.asset_id}</strong><Badge value={item.risk_level} /></div>
                  <small>{item.make_model || 'Heavy vehicle'}</small>
                  <div className="vehicle-foot"><span className={tone(status)}>{label(status)}</span>
                    {hasForecast && <span className="amber">Forecast</span>}
                  </div>
                </button>
              )
            })}
          </div>
          {!vehicles.length && <Empty>{fleet.error ? 'No fleet data available.' : REPLAY_MODE ? 'Loading the synthetic fleet.' : 'Waiting for stored vehicle records.'}</Empty>}
        </Panel>
        <div className="operator-view">
          <SensorHistory asset={vehicle} graph={graph} historyError={history.error} sensor={sensor}
            setSensor={setSensor} threshold={thresholds?.[sensor]} formatTime={formatTime} />
          {vehicle && <VehicleEvidence asset={vehicle} forecast={forecast} dataStatus={dataStatus(vehicle)} formatTime={formatTime} />}
        </div>
        {vehicle && (
          <section className="panel secondary-panel" aria-label="Vehicle components">
            <details className="reading-details">
              <summary><CarFront size={17} /> {id} component inspection</summary>
              <TruckDiagram components={components} selected={component} onSelect={setComponent} />
              <div className="component-grid">{Object.entries(components).map(([name, item]) => (
                <button type="button" key={name} onClick={() => setComponent(name)}
                  aria-pressed={component === name} className={`component ${component === name ? 'active' : ''}`}>
                  <div><span>{label(name)}</span><strong className={tone(item.status)}>{fmt(item.score, 0)}</strong></div>
                  <Badge value={item.status} />
                </button>
              ))}</div>
              <div className="component-detail">
                <strong>{label(component)} analysis</strong>
                <p>{components[component]?.status === 'NOT_ASSESSED' ? 'No demo rules are configured for this component.'
                  : components[component]?.status === 'UNKNOWN' ? 'Insufficient readings to assess this component.'
                    : (components[component]?.issues || []).map(issue => `${issue.parameter}: ${fmt(issue.value, 2)} ${readingUnit(issue.unit)} (${label(issue.severity)})`).join(' · ')
                      || 'No configured sensor rule triggered for this component.'}</p>
              </div>
            </details>
          </section>
        )}
        <div className="split">
          <MaintenanceAlerts replayAlerts={replay.data?.alerts} formatTime={formatTime} filter={filter}
            setFilter={setFilter} cursors={alertCursors} setCursors={setAlertCursors} />
          <Panel id="predictions" title="Predictive warnings" icon={Clock} extra={<span className="count">{warnings.length}</span>}>
            {warnings.map(warning => (
              <article className="forecast" key={`${warning.asset_id}-${warning.sensor_field}`}>
                <div className="alert-title"><strong>{warning.asset_id} · {warning.parameter}</strong><Badge value="EARLY_WARNING" /></div>
                <div className="forecast-value">{fmt(warning.remaining, 1)}<small> seconds remaining (est.)</small></div>
                <p>{warning.explanation}</p>
                <div className="subtle">Trend R² {fmt(warning.trend_r2, 3)} · {formatTime(Date.parse(warning.timestamp))}</div>
              </article>
            ))}
            {!warnings.length && <Empty>{freshCount ? 'No unexpired forecast in the latest readings.' : 'Forecasts are unavailable without recent telemetry.'}</Empty>}
            <div className="footnote">Forecasts estimate threshold crossings from recent sensor trends.</div>
          </Panel>
        </div>
        <footer><span>DriftGuard AI · Vehicle maintenance prototype</span><span>Demo thresholds · Experimental ML limited to the reference vehicle</span></footer>
      </main>
    </div>
  )
}
