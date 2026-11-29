import { useCallback, useEffect, useState } from 'react'
import { Activity, AlertTriangle, ArrowUpRight, Bell, CarFront, ChartNoAxesCombined, ChevronRight, Clock, Cpu, Database, Gauge, LayoutDashboard, Radio, ShieldCheck, Thermometer, Truck, Zap } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useFleetReplay } from './replay'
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
  { key: 'engine_coolant_temp_c', name: 'Coolant temperature', unit: '°C', color: '#39d8ff', icon: Thermometer },
  { key: 'engine_engine_temp_c', name: 'Engine temperature', unit: '°C', color: '#39d8ff', icon: Thermometer },
  { key: 'engine_oil_pressure_psi', name: 'Oil pressure', unit: 'PSI', color: '#a78bfa', icon: Gauge },
  { key: 'cooling_coolant_level_pct', name: 'Coolant level', unit: '%', color: '#2dd4bf', icon: Activity },
  { key: 'electrical_battery_voltage', name: 'Battery voltage', unit: 'V', color: '#fbbf24', icon: Zap },
  { key: 'transmission_transmission_temp_c', name: 'Transmission temperature', unit: '°C', color: '#fb7185', icon: Thermometer },
  { key: 'vibration_magnitude', name: 'Vibration magnitude', unit: '', color: '#93c5fd', icon: Activity },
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
function Ring({ score, status, small = false }) {
  const n = score == null ? 0 : Math.max(0, Math.min(100, Number(score) || 0))
  return <div className={`ring ${tone(status)} ${small ? 'small' : ''}`} style={{ '--progress': `${n}%` }}><div><strong>{fmt(score, 0)}</strong><span>/ 100</span></div></div>
}
function Panel({ title, icon: Icon, children, id, extra }) {
  return <section id={id} className="panel"><div className="panel-head"><div><h2>{Icon && <Icon size={19} />}{title}</h2></div>{extra}</div>{children}</section>
}
function Empty({ children }) { return <div className="empty">{children}</div> }
function Stat({ title, value, note, icon: Icon, color }) {
  return <div className={`stat ${color || ''}`}><div className="stat-icon"><Icon size={20}/></div><div className="stat-name">{title}</div><strong>{value}</strong><div className="subtle">{note}</div></div>
}
function TruckDiagram({ components, selected, onSelect }) {
  const areas = [ ['engine', 255, 94], ['cooling', 287, 83], ['electrical', 214, 114], ['transmission', 181, 115], ['brakes', 68, 142], ['tyres', 266, 142], ['intake', 247, 59], ['vibration', 128, 105] ]
  return <div className="truck-visual"><svg viewBox="0 0 340 185" role="img" aria-label="Schematic truck with component locations"><defs><linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#253b51"/><stop offset="1" stopColor="#101b2a"/></linearGradient></defs><path d="M20 128H320M20 162H320" stroke="#23374a" strokeDasharray="4 5"/><rect x="24" y="43" width="190" height="83" rx="7" fill="url(#body)" stroke="#536b81"/><path d="M220 126V48H277L309 81V126Z" fill="url(#body)" stroke="#536b81" strokeLinejoin="round"/><path d="M231 58H273L293 83H231Z" fill="#102638" stroke="#50788b"/><path d="M30 126H310V139H30Z" fill="#25384a" stroke="#536b81"/>{[68,108,266].map(x=><g key={x}><circle cx={x} cy="143" r="18" fill="#0a101b" stroke="#526679" strokeWidth="4"/><circle cx={x} cy="143" r="7" fill="#334c61"/></g>)}{areas.map(([name,x,y])=><g key={name} className={`hotspot ${tone(components[name]?.status)} ${selected === name ? 'chosen' : ''}`} role="button" tabIndex={0} aria-label={`Inspect ${name}`} onClick={()=>onSelect(name)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(name)}}}><title>{name}: {label(components[name]?.status)}</title><circle cx={x} cy={y} r="11" className="halo"/><circle cx={x} cy={y} r="5" className="core"/></g>)}</svg><span className="subtle">Illustrative component layout · select a hotspot or card</span></div>
}
function MaintenanceAlerts({ replayAlerts, filter, setFilter, cursors, setCursors }) {
  const cursor = cursors.at(-1)
  const load = useCallback(signal => {
    const query = new URLSearchParams({ limit: ALERT_PAGE_SIZE })
    if (filter !== 'ALL') query.set('priority', filter)
    if (cursor) query.set('cursor', cursor)
    return get(`/api/alerts?${query}`, signal)
  }, [filter, cursor])
  const api = usePoll(load)
  let alerts = api.data?.alerts || []
  let nextCursor = api.data?.next_cursor

  if (REPLAY_MODE) {
    const matching = (replayAlerts || []).filter(alert => filter === 'ALL' || alert.priority === filter)
    const start = cursor ? matching.findIndex(alert => alert.event_id === cursor) + 1 : 0
    alerts = matching.slice(start, start + ALERT_PAGE_SIZE)
    nextCursor = matching.length > start + ALERT_PAGE_SIZE ? alerts.at(-1).event_id : null
  }

  return (
    <Panel id="alerts" title="Maintenance alert center" icon={Bell} extra={
      <select value={filter} aria-label="Alert priority" onChange={event => {
        setFilter(event.target.value)
        setCursors([])
      }}>
        <option value="ALL">All priorities</option>
        <option>URGENT</option>
        <option>HIGH</option>
        <option>CHECK DATA</option>
      </select>
    }>
      {api.error && <div className="notice error" role="alert">Could not load maintenance alerts: {api.error}</div>}
      <div className="alert-list">
        {alerts.map((alert, index) => (
          <div className="alert" key={alert.event_id || index}>
            <div className={`alert-icon ${tone(alert.priority)}`}><AlertTriangle size={18}/></div>
            <div>
              <div className="alert-title"><strong>{alert.asset_id}</strong><Badge value={alert.priority}/></div>
              <p>{(alert.detected_issues?.length ? alert.recommendations?.[0]?.recommendation : alert.early_warnings?.[0]?.explanation) || alert.recommendations?.[0]?.recommendation || 'Maintenance event recorded.'}</p>
              <small>{clock(alert.timestamp)} · {label(alert.risk_level)} · stored event</small>
            </div>
          </div>
        ))}
      </div>
      {!alerts.length && !api.error && (
        <Empty>{!REPLAY_MODE && !api.data ? 'Loading maintenance alerts.' : 'No matching stored alert events.'}</Empty>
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
export default function App() {
  const replay = useFleetReplay(REPLAY_MODE)
  const apiFleet = usePoll(loadApiFleet)
  const fleet = REPLAY_MODE ? replay : apiFleet
  const [selected, setSelected] = useState('')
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
  const now = REPLAY_MODE ? Date.parse(replay.frames?.[replay.step]?.timestamp) : wallClock
  const vehicles = fleet.data?.vehicles || []
  const vehicle = vehicles.find(v=>v.asset_id===selected) || vehicles[0]
  const id = vehicle?.asset_id || ''
  const loadHistory = useCallback(async signal => id
    ? { id, ...await get(`/api/vehicles/${encodeURIComponent(id)}/history?limit=100`, signal) }
    : { id, history: [] }, [id])
  const apiHistory = usePoll(loadHistory)
  const history = REPLAY_MODE
    ? { data: { id, history: replay.data?.histories.get(id) || [] } }
    : apiHistory
  const overview = fleet.data?.overview
  const activeSensor = sensors.find(s=>s.key===sensor) || sensors[0]
  const graph = (history.data?.id === id ? history.data.history || [] : []).map(e=>({ time: Date.parse(e.timestamp), value: e.telemetry?.[sensor] == null ? null : Number(e.telemetry[sensor]) })).filter(e=>Number.isFinite(e.time)).map(e=>({...e,value:Number.isFinite(e.value)?e.value:null}))
  const components = vehicle?.component_health || {}
  const issues = vehicle?.fault_explanations || []
  const recommendations = vehicle?.maintenance_recommendations || []
  const restartReplay = () => {
    setAlertCursors([])
    replay.restart()
  }
  // Remove forecasts whose estimated crossing time has already passed.
  const warnings = fleet.error ? [] : (fleet.data?.warnings || []).map(w=>({...w, remaining: Number(w.estimated_seconds_to_warning) - Math.max(0,(now-Date.parse(w.timestamp))/1000)})).filter(w=>Number.isFinite(w.remaining)&&w.remaining>0&&now-Date.parse(w.timestamp)<=15000)
  const freshCount = fleet.error ? 0 : vehicles.filter(v=>v.data_status==='RECENT' && now-Date.parse(v.timestamp)<=15000).length
  const vehicleRecent = !fleet.error && vehicle?.data_status==='RECENT' && now-Date.parse(vehicle.timestamp)<=15000
  const online = !!fleet.data && !fleet.error
  const nav = [{name:'Fleet overview',id:'overview',icon:LayoutDashboard},{name:'Vehicle intelligence',id:'vehicles',icon:Truck},{name:'Sensor analytics',id:'analytics',icon:ChartNoAxesCombined},{name:'Maintenance alerts',id:'alerts',icon:Bell},{name:'Predictive warnings',id:'predictions',icon:Cpu}]
  return <div className="shell">
    <aside className="sidebar"><div className="brand"><div className="brand-mark"><ShieldCheck size={25}/></div><div>DriftGuard<span> AI</span><small>FLEET INTELLIGENCE</small></div></div><div className="nav-label">WORKSPACE</div><nav>{nav.map(({name,id,icon:Icon})=><a key={id} href={`#${id}`} aria-label={name}><Icon size={18}/><span>{name}</span><ChevronRight size={14} className="nav-arrow"/></a>)}</nav><div className="side-bottom"><div className="side-card"><Radio size={18}/><strong>{REPLAY_MODE ? 'Synthetic fleet replay' : 'Telemetry API'}</strong><span>{REPLAY_MODE ? 'Recorded from the DriftGuard scoring pipeline' : 'Scored events → SQLite → API'}</span></div></div></aside>
    <main><header className="topbar"><div><h1>Fleet health dashboard</h1></div><div className="connection">{REPLAY_MODE ? <div><strong>Synthetic replay</strong><small>{replay.finished ? 'Replay complete' : replay.frames ? `${replay.frames.length - 1}-second fleet scenario` : 'Loading fleet data'}</small></div> : <><Badge value={online?'ONLINE':fleet.error?'OFFLINE':'CONNECTING'}/><div><strong>{online?'API connected':fleet.error?'API unavailable':'Connecting to API'}</strong><small>{fleet.updated ? `Last API sync ${clock(fleet.updated)}` : 'Awaiting API response'}</small></div></>}</div></header>
      {fleet.error && <div className="notice error" role="alert"><AlertTriangle size={18}/><div>{REPLAY_MODE ? fleet.error : `API connection failed: ${fleet.error}. ${fleet.data ? 'Showing last received snapshot.' : 'Start FastAPI on port 8000.'}`}</div></div>}
      <div className="hero" id="overview"><div><h2>{REPLAY_MODE ? 'Fleet telemetry replay' : 'Vehicle monitoring'}</h2><p>{REPLAY_MODE ? 'Follow a rising coolant trend, compare it with a steady truck, and see how a stopped sensor feed becomes stale.' : 'Review recent readings, sensor evidence and maintenance alerts for your fleet.'}</p></div><div className="hero-metric"><Ring score={overview?.average_health_score} status={overview?.average_health_score==null?'UNKNOWN':overview.average_health_score<50?'CRITICAL':overview.average_health_score<80?'WARNING':'NORMAL'}/><div><div className="eyebrow">FLEET HEALTH INDEX</div><h3>{freshCount} / {vehicles.length} recent</h3><span className="subtle">Last stored rule-based scores</span></div></div></div>
      {REPLAY_MODE && replay.frames && <div className="notice replay-controls">
        <div className="replay-buttons">
          <button type="button" onClick={replay.finished ? restartReplay : () => replay.setPlaying(!replay.playing)}>
            {replay.finished ? 'Replay again' : replay.playing ? 'Pause' : 'Resume'}
          </button>
          {!replay.finished && <button type="button" onClick={restartReplay}>Restart</button>}
        </div>
        <span className="replay-clock">{replay.step}s / {replay.frames.length - 1}s</span>
        {replay.step >= replay.comparison.crossingSecond &&
          <strong>{replay.comparison.assetId} forecast the {replay.comparison.threshold}°C warning {replay.comparison.crossingSecond - replay.comparison.forecastSecond} seconds before crossing it.</strong>}
      </div>}
      <div className="stats"><Stat title="Vehicles monitored" value={fmt(overview?.total_vehicles,0)} note="Distinct assets" icon={Truck}/><Stat title="Normal under rules" value={fmt(overview?.healthy_vehicles,0)} note="Last stored snapshot" icon={ShieldCheck} color="green"/><Stat title="Critical vehicles" value={fmt(overview?.critical_vehicles,0)} note={`Warning: ${fmt(overview?.warning_vehicles,0)}`} icon={AlertTriangle} color="red"/><Stat title="Alert events" value={fmt(overview?.total_alert_events,0)} note="Recorded maintenance events" icon={Bell} color="amber"/></div>
      <div className="notice"><Database size={17}/><span>{freshCount} recent / {vehicles.length-freshCount} not recent · {fmt(overview?.total_health_records,0)} scored readings. {REPLAY_MODE ? 'Freshness follows the replay clock.' : vehicles.length > 0 && freshCount === 0 ? 'Showing stored readings while waiting for new telemetry.' : 'API polls every 2 seconds.'}</span></div>
      <Panel id="vehicles" title="Fleet status"  icon={Truck} extra={<span className="subtle">Select a vehicle</span>}><div className="vehicle-grid">{vehicles.map(v=><button key={v.asset_id} onClick={()=>{setSelected(v.asset_id);setComponent('engine')}} className={`vehicle-card ${id===v.asset_id?'active':''}`}><div className="vehicle-top"><Truck size={24}/><Badge value={v.risk_level}/></div><div className="vehicle-mid"><div><strong>{v.asset_id}</strong><small>{v.make_model || 'Heavy vehicle'}</small></div><Ring small score={v.health_score} status={v.risk_level}/></div><div className="vehicle-foot"><span>{!fleet.error && v.data_status==='RECENT' && now-Date.parse(v.timestamp)<=15000?'Recent data':'Not recent'}</span><ChevronRight size={16}/></div></button>)}</div>{vehicles.length===0&&<Empty>{fleet.error ? 'No fleet data available.' : REPLAY_MODE ? 'Loading the synthetic fleet.' : 'Waiting for stored vehicle records.'}</Empty>}</Panel>
      {vehicle&&<div className="split"><Panel title={`${id} / component health`}  icon={CarFront} extra={<Badge value={vehicleRecent?'RECENT':fleet.error?'OFFLINE':vehicle.data_status==='RECENT'?'STALE':vehicle.data_status}/>}><TruckDiagram components={components} selected={component} onSelect={setComponent}/><div className="component-grid">{Object.entries(components).map(([name,c])=><button key={name} onClick={()=>setComponent(name)} className={`component ${component===name?'active':''}`}><div><span>{label(name)}</span><strong className={tone(c.status)}>{fmt(c.score,0)}</strong></div><Badge value={c.status}/></button>)}</div><div className="component-detail"><strong>{label(component)} analysis</strong><p>{components[component]?.status==='NOT_ASSESSED'?'Sensor readings are available, but no validated demo rules are configured for this component.':components[component]?.status==='UNKNOWN'?'Insufficient readings to assess this component.':(components[component]?.issues||[]).map(i=>`${i.parameter}: ${fmt(i.value,2)} ${i.unit} (${label(i.severity)})`).join(' · ')||'No configured sensor rule triggered for this component.'}</p></div></Panel><Panel title="Explainable health"  icon={Cpu} extra={<Badge value={vehicle.risk_level}/>}><div className="detail-head"><Ring small score={vehicle.health_score} status={vehicle.risk_level}/><div><h3>{id}</h3><div className="subtle">Last reading {clock(vehicle.timestamp)}</div><div className="subtle">Priority: {label(vehicle.recommendation_priority||vehicle.maintenance_priority)}</div></div></div><h4>Sensor evidence</h4>{issues.length?issues.map((i,n)=><div className="evidence" key={n}><Badge value={i.severity}/><p>{i.explanation}</p></div>):<Empty>No configured sensor rule triggered.</Empty>}<h4>Reported diagnostics</h4><div className="chips">{(vehicle.diagnostic_explanations||[]).map((d,n)=><span key={n} title={d.description}>{d.code} · {d.description}</span>)}{!vehicle.diagnostic_explanations?.length&&<span>No DTC reported</span>}</div><h4>Experimental ML</h4><div className="evidence"><Badge value={vehicle.ml_status}/><p>{vehicle.ml_explanation || 'ML result unavailable.'}</p><small>{label(vehicle.ml_reliability)}</small></div><h4>Recommended actions</h4>{recommendations.map((r,n)=><div key={n} className="action"><ArrowUpRight size={16}/><span>{r.recommendation}</span></div>)}</Panel></div>}
      <Panel id="analytics" title="Sensor history"  icon={Activity} extra={<span className="subtle">{id||'No vehicle selected'}</span>}><div className="sensor-grid">{sensors.map(s=><button key={s.key} onClick={()=>setSensor(s.key)} className={`sensor ${sensor===s.key?'active':''}`}><s.icon size={17}/><span>{s.name}</span><strong>{fmt(vehicle?.telemetry?.[s.key],2)} <small>{s.unit}</small></strong></button>)}</div>{history.error&&<div className="notice error">History API: {history.error}</div>}<div className="chart-title"><span style={{color:activeSensor.color}}>●</span> {activeSensor.name} {activeSensor.unit&&`(${activeSensor.unit})`}</div>{graph.some(g=>g.value!==null)?<div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={graph} margin={{top:10,right:18,left:0,bottom:8}}><CartesianGrid stroke="#243549" strokeDasharray="4 4" vertical={false}/><XAxis dataKey="time" type="number" domain={['dataMin','dataMax']} tickFormatter={clock} stroke="#8ba0b7" fontSize={11}/><YAxis domain={['auto','auto']} stroke="#8ba0b7" fontSize={11}/><Tooltip labelFormatter={clock} formatter={v=>[fmt(v,2),activeSensor.name]} contentStyle={{background:'#101b29',border:'1px solid #34465d',borderRadius:10,color:'#e5edf7'}}/><Line type="linear" dataKey="value" stroke={activeSensor.color} strokeWidth={2.5} dot={graph.length<10} isAnimationActive={false} connectNulls={false}/></LineChart></ResponsiveContainer></div>:<Empty>No valid sensor history for this selection yet.</Empty>}</Panel>
      <div className="split"><MaintenanceAlerts replayAlerts={replay.data?.alerts} filter={filter} setFilter={setFilter} cursors={alertCursors} setCursors={setAlertCursors} /><Panel id="predictions" title="Predictive warnings"  icon={Clock} extra={<span className="count">{warnings.length}</span>}>{warnings.length?warnings.map((w,n)=><div className="forecast" key={`${w.asset_id}-${w.sensor_field}-${n}`}><div className="alert-title"><strong>{w.asset_id} · {w.parameter}</strong><Badge value="EARLY_WARNING"/></div><div className="forecast-value">{fmt(w.remaining,1)}<small> seconds remaining (est.)</small></div><p>{w.explanation}</p><div className="subtle">Trend R²: {fmt(w.trend_r2,3)} · {clock(w.timestamp)}</div></div>):<Empty>{freshCount===0?'No recent telemetry. Live forecasts are unavailable.':'No unexpired early warnings in the latest readings.'}</Empty>}<div className="footnote">Forecasts estimate when a sensor reading may cross a configured threshold.</div></Panel></div>
      <footer><span>DriftGuard AI · Vehicle maintenance prototype</span><span>Demonstration thresholds · Experimental single-vehicle ML baseline</span></footer>
    </main></div>
}
