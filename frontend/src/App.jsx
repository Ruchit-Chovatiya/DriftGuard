import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useMatch, useSearchParams } from 'react-router-dom'
import { Activity, Bell, ChevronRight, LayoutDashboard, MapPin, ShieldCheck, Truck } from 'lucide-react'
import AlertsPage from './AlertsPage'
import FleetOverview from './FleetOverview'
import { fleetRank, servicePath, vehiclePath } from './fleet'
import { useFleetReplay } from './replay'
import { getApi, loadApiFleet, REPLAY_MODE, usePoll } from './telemetryApi'
import { Badge, Empty, Panel } from './ui'
import './App.css'

const VehicleDetail = lazy(() => import('./VehicleDetail'))

const ServiceFinder = lazy(() => import('./ServiceFinder'))

function ReplayStatus({ replay }) {
  const progress = replay.finished ? `${replay.step}s · Complete` : `${replay.step}s / ${replay.frames?.length - 1}s`
  return (
    <span className="source-pill">
      <Activity size={13} aria-hidden="true" />
      <strong>Synthetic replay</strong>
      <span className="source-progress">{replay.error ? 'Unavailable' : !replay.frames ? 'Loading' : progress}</span>
    </span>
  )
}

function Navigation({ activeTruck, page }) {
  const sections = [
    { label: 'Fleet Overview', icon: LayoutDashboard, to: '/', page: 'fleet', end: true },
    { label: 'Vehicle Detail', icon: Truck, to: vehiclePath(activeTruck), page: 'detail' },
    { label: 'Alerts', icon: Bell, to: '/alerts', page: 'alerts' },
    { label: 'Service Finder', icon: MapPin, to: servicePath(activeTruck), page: 'service' },
  ]
  return (
    <aside className="sidebar">
      <Link className="brand" to="/" aria-label="DriftGuard AI home">
        <span className="brand-mark"><ShieldCheck size={23} aria-hidden="true" /></span>
        <span>DriftGuard <b>AI</b><small>Fleet maintenance</small></span>
      </Link>
      <nav aria-label="Main navigation">
        {sections.map(({ label, icon: Icon, to, page: section, end }) => (
          <NavLink to={to} key={label} end={end} aria-label={label} className={page === section ? 'current' : undefined}>
            <Icon size={19} aria-hidden="true" /><span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-bottom"><Activity size={16} aria-hidden="true" />{REPLAY_MODE ? 'Replay workspace' : 'Telemetry workspace'}</div>
    </aside>
  )
}

function describeTime(time) {
  return Number.isFinite(time) ? new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'
}

export default function App() {
  const replay = useFleetReplay(REPLAY_MODE)
  const apiFleet = usePoll(loadApiFleet)
  const fleet = REPLAY_MODE ? replay : apiFleet
  const [wallClock, setWallClock] = useState(Date.now)
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const match = useMatch('/vehicles/:truckId')
  const page = match ? 'detail' : pathname === '/alerts' ? 'alerts' : pathname === '/service' ? 'service' : 'fleet'
  const loading = !fleet.data && !fleet.error

  useEffect(() => {
    if (REPLAY_MODE) return
    const timer = setInterval(() => setWallClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const origin = Date.parse(replay.frames?.[0]?.timestamp)
  const now = REPLAY_MODE ? Date.parse(replay.frames?.[replay.step]?.timestamp) : wallClock
  const formatTime = time => REPLAY_MODE && Number.isFinite(time) ? `T+${Math.round((time - origin) / 1000)}s` : describeTime(time)
  const staleAfter = replay.staleAfterSeconds ?? fleet.data?.overview?.stale_after_seconds ?? 15
  const warnings = (fleet.error ? [] : fleet.data?.warnings || []).flatMap(warning => {
    const age = Math.max(0, (now - Date.parse(warning.timestamp)) / 1000)
    const remaining = Number(warning.estimated_seconds_to_warning) - age
    return Number.isFinite(remaining) && age <= staleAfter && remaining > 0 ? [{ ...warning, remaining }] : []
  }).sort((a, b) => a.remaining - b.remaining)

  const vehicles = (fleet.data?.vehicles || []).map(asset => {
    const age = now - Date.parse(asset.timestamp)
    const freshness = fleet.error ? 'OFFLINE'
      : asset.data_status === 'RECENT' && age > staleAfter * 1000 ? 'STALE' : asset.data_status
    const forecasts = freshness === 'RECENT' ? warnings.filter(item => item.asset_id === asset.asset_id) : []
    const summary = { asset, freshness, forecasts, forecast: forecasts[0] }
    return { ...summary, rank: fleetRank(summary) }
  }).sort((a, b) => a.rank - b.rank || a.asset.asset_id.localeCompare(b.asset.asset_id))

  const detailsId = match?.params.truckId || ''
  const requestedTruck = detailsId || params.get('truck')
  const current = vehicles.find(item => item.asset.asset_id === detailsId)
  const activeTruck = requestedTruck || vehicles[0]?.asset.asset_id || 'TRUCK_001'
  const loadHistory = useCallback(async signal => detailsId
    ? { id: detailsId, ...await getApi(`/api/vehicles/${encodeURIComponent(detailsId)}/history?limit=100`, signal) }
    : { id: '', history: [] }, [detailsId])
  const history = usePoll(loadHistory, !REPLAY_MODE && Boolean(detailsId))
  const thresholds = replay.thresholds ?? fleet.data?.overview?.sensor_thresholds
  const readings = REPLAY_MODE ? replay.data?.histories.get(detailsId) : history.data?.id === detailsId ? history.data.history : []

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  const titles = { fleet: 'Fleet Overview', detail: detailsId, alerts: 'Alerts', service: 'Service Finder' }
  const subtitles = {
    fleet: REPLAY_MODE ? 'This synthetic replay covers 10 trucks. The separate Condense test covered 3.' : 'See which vehicles need attention and why.',
    detail: current?.asset.make_model || 'Vehicle condition and service evidence',
    alerts: 'Review active and past vehicle incidents.',
    service: 'Find a garage suited to the vehicle’s service needs.',
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#workspace-content">Skip to main content</a>
      <Navigation activeTruck={activeTruck} page={page} />
      <main id="workspace-content" className="workspace">
        <div className="workspace-top">
          <span className="breadcrumb">Maintenance <ChevronRight size={13} aria-hidden="true" /> {page === 'detail' ? 'Vehicles' : titles[page]}</span>
          {REPLAY_MODE ? <ReplayStatus replay={replay} />
            : <Badge status={fleet.error ? 'OFFLINE' : fleet.data ? 'ONLINE' : 'CONNECTING'} />}
        </div>
        <header className="page-heading"><h1>{titles[page]}</h1><p>{subtitles[page]}</p></header>
        {fleet.error && <p className="state-notice" role="alert">
          {REPLAY_MODE ? fleet.error : `Telemetry API unavailable. ${fleet.data ? 'Showing the last received snapshot.' : 'Check the FastAPI connection.'}`}
        </p>}
        <div className="page-entry" key={page}>
          <Suspense fallback={<Panel><Empty>Loading workspace…</Empty></Panel>}>
            <Routes>
              <Route index element={<FleetOverview vehicles={vehicles} formatTime={formatTime} loading={loading} />} />
              <Route path="vehicles/:truckId" element={current
                ? <VehicleDetail vehicle={current} readings={readings || []} historyError={history.error}
                  vehicles={vehicles} formatTime={formatTime} thresholds={thresholds} now={now}
                  replayMode={REPLAY_MODE} replayAlerts={replay.data?.alerts} staleAfter={staleAfter}
                  focusField={replay.focusSensors?.[detailsId]} />
                : <Panel><Empty>{loading ? 'Loading vehicle data…' : 'This vehicle is unavailable at the current replay time.'}</Empty><Link className="text-link" to="/">Back to fleet overview</Link></Panel>} />
              <Route path="alerts" element={<AlertsPage replayMode={REPLAY_MODE} replayAlerts={replay.data?.alerts} vehicles={vehicles} thresholds={thresholds} formatTime={formatTime} />} />
              <Route path="service" element={<ServiceFinder vehicles={vehicles} replayMode={REPLAY_MODE} />} />
              <Route path="*" element={<Panel><Empty>This page does not exist.</Empty><Link className="text-link" to="/">Back to fleet overview</Link></Panel>} />
            </Routes>
          </Suspense>
        </div>
      </main>
    </div>
  )
}
