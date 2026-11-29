import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, LocateFixed, MapPin, Wrench } from 'lucide-react'
import { fmt, systems, vehiclePath } from './fleet'
import { coordinates, distanceKm } from './geo'
import { Empty, Panel } from './ui'
import GarageMap from './GarageMap'

const depot = { lat: 23.0225, lon: 72.5714 }
const samples = [
  { id: 'north', name: 'North Yard Fleet Workshop', address: 'North depot area, Ahmedabad (simulated)', point: { lat: 23.0372, lon: 72.5641 }, services: ['Cooling system', 'Engine diagnostics', 'General vehicle repair'], commercial: true },
  { id: 'west', name: 'West Loop Commercial Service', address: 'West depot area, Ahmedabad (simulated)', point: { lat: 23.027, lon: 72.545 }, services: ['Cooling system', 'Electrical and batteries', 'Brakes'], commercial: true },
  { id: 'central', name: 'Central Bay Auto Care', address: 'Central depot area, Ahmedabad (simulated)', point: { lat: 23.010, lon: 72.577 }, services: ['Cooling system', 'Electrical and batteries'], commercial: null },
  { id: 'east', name: 'East Gate Drivetrain Centre', address: 'East depot area, Ahmedabad (simulated)', point: { lat: 23.018, lon: 72.601 }, services: ['Transmission', 'General vehicle repair'], commercial: true },
  { id: 'south', name: 'South Junction Tyre & Brake', address: 'South depot area, Ahmedabad (simulated)', point: { lat: 22.996, lon: 72.560 }, services: ['Tyres', 'Brakes'], commercial: true },
]

function truckPoint(asset) {
  const data = asset?.telemetry
  return coordinates(data?.gps_latitude ?? data?.location_latitude ?? data?.latitude ?? data?.gps_lat ?? data?.location_lat,
    data?.gps_longitude ?? data?.location_longitude ?? data?.longitude ?? data?.gps_lon ?? data?.location_lon)
}

export default function ServiceFinder({ vehicles, replayMode }) {
  const [params, setParams] = useSearchParams()
  const truck = params.get('truck') || ''
  const vehicle = vehicles.find(item => item.asset.asset_id === truck)
  const service = systems.find(system => system.id === params.get('system'))?.service || ''
  const known = replayMode ? null : truckPoint(vehicle?.asset)
  const [latitude, setLatitude] = useState(null)
  const [longitude, setLongitude] = useState(null)
  const suggestedOrigin = replayMode ? depot : known
  const latInput = latitude ?? (suggestedOrigin ? String(suggestedOrigin.lat) : '')
  const lonInput = longitude ?? (suggestedOrigin ? String(suggestedOrigin.lon) : '')
  const [mode, setMode] = useState(replayMode ? 'sample' : 'live')
  const [searchedOrigin, setSearchedOrigin] = useState(null)
  const [selected, setSelected] = useState('')
  const [onlyMatches, setOnlyMatches] = useState(Boolean(service) && replayMode)
  const [lookup, setLookup] = useState({ state: 'idle', garages: [] })
  const [locationError, setLocationError] = useState('')
  const pending = useRef()
  const availableOnHost = import.meta.env.BASE_URL === '/'

  useEffect(() => () => pending.current?.abort(), [])

  async function search(point) {
    if (!point) {
      setLookup({ state: 'error', garages: [], message: 'Enter a valid latitude and longitude or use your location.' })
      return
    }
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setLookup({ state: 'loading', garages: [] })
    setSearchedOrigin(point)
    setSelected('')
    const query = new URLSearchParams({ lat: point.lat.toFixed(3), lon: point.lon.toFixed(3) })
    try {
      const response = await fetch(`/api/garages?${query}`, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
      })
      if (!response.ok) throw new Error('Lookup failed')
      const result = await response.json()
      if (!Array.isArray(result.garages)) throw new Error('Invalid response')
      if (!controller.signal.aborted) {
        const garages = result.garages.filter(garage => /^(?:node|way|relation)\/[1-9]\d*$/.test(garage.id)
          && coordinates(garage.point?.lat, garage.point?.lon) && Array.isArray(garage.services))
          .map(garage => ({ ...garage, distance: distanceKm(point, garage.point) }))
        setLookup({ state: 'ready', garages })
      }
    } catch {
      if (!controller.signal.aborted) setLookup({ state: 'error', garages: [], message: 'Real garage lookup is temporarily unavailable.' })
    }
  }

  function useLocation() {
    if (!navigator.geolocation) {
      setLocationError('Device location is unavailable. Enter coordinates instead.')
      return
    }
    setLocationError('')
    navigator.geolocation.getCurrentPosition(position => {
      setLatitude(String(position.coords.latitude))
      setLongitude(String(position.coords.longitude))
    }, () => setLocationError('Location access is unavailable. Enter coordinates instead.'), { timeout: 8000 })
  }

  function change(key, value) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  function changeMode(next) {
    if (next === mode) return
    pending.current?.abort()
    setLookup({ state: 'idle', garages: [] })
    setSearchedOrigin(null)
    setSelected('')
    setOnlyMatches(next === 'sample' && Boolean(service))
    setMode(next)
  }

  const fallback = mode === 'live' && (lookup.state === 'error' || (lookup.state === 'ready' && !lookup.garages.length))
  const showSamples = mode === 'sample' || fallback
  const origin = showSamples ? depot : searchedOrigin ?? suggestedOrigin
  const simulated = origin === depot || (replayMode && origin?.lat === depot.lat && origin?.lon === depot.lon)
  const originLabel = simulated ? 'Simulated Ahmedabad depot' : 'Search origin'
  const options = useMemo(() => (showSamples ? samples.map(garage => ({ ...garage, distance: distanceKm(depot, garage.point) })) : lookup.garages)
    .map(garage => ({ ...garage, matches: !service || garage.services.includes(service) }))
    .sort((a, b) => Number(b.matches) - Number(a.matches) || a.distance - b.distance),
  [showSamples, lookup.garages, service])
  const visible = useMemo(() => onlyMatches ? options.filter(garage => garage.matches) : options, [options, onlyMatches])
  const active = visible.find(garage => garage.id === selected) ?? visible[0]

  return (
    <>
      {vehicle && <div className="context-row"><Link className="text-link" to={vehiclePath(truck, params.get('system'))}><ArrowLeft size={16} />{truck} details</Link></div>}
      <Panel title="Service search" className="garage-search">
        <div className="service-controls">
          <label className="field-label">Truck<select aria-label="Truck" value={truck} onChange={event => change('truck', event.target.value)}>
            <option value="">Choose a truck</option>
            {truck && !vehicle && <option value={truck}>{truck}</option>}
            {vehicles.map(({ asset }) => <option key={asset.asset_id} value={asset.asset_id}>{asset.asset_id}</option>)}
          </select></label>
          <label className="field-label">Service need<select aria-label="Service need" value={params.get('system') || ''} onChange={event => change('system', event.target.value)}>
            <option value="">Any service</option>
            {systems.map(system => (
              <option key={system.id} value={system.id}>{system.id === 'intake' || system.id === 'vibration' ? system.name : system.service}</option>
            ))}
          </select></label>
          <div className="service-mode" role="group" aria-label="Garage lookup mode">
            <button type="button" aria-pressed={mode === 'sample'} onClick={() => changeMode('sample')}>Sample garages</button>
            <button type="button" aria-pressed={mode === 'live'} onClick={() => changeMode('live')}>Search real locations</button>
          </div>
        </div>
        {mode === 'sample' ? <p className="state-notice sample-notice"><MapPin size={18} />Simulated Ahmedabad depot · Sample garage names and locations are fictional.</p>
          : !availableOnHost ? <Empty>Live lookup is available on the Vercel app. Sample garages work here.</Empty>
            : <form className="location-form" onSubmit={event => { event.preventDefault(); search(coordinates(latInput, lonInput)) }}>
              <label className="field-label">Latitude<input inputMode="decimal" value={latInput} onChange={event => setLatitude(event.target.value)} placeholder="23.0225" /></label>
              <label className="field-label">Longitude<input inputMode="decimal" value={lonInput} onChange={event => setLongitude(event.target.value)} placeholder="72.5714" /></label>
              <button className="secondary-button" type="button" onClick={useLocation}><LocateFixed size={16} />Use my location</button>
              {known && <button className="secondary-button" type="button" onClick={() => { setLatitude(String(known.lat)); setLongitude(String(known.lon)); search(known) }}>Use {vehicle.freshness === 'RECENT' ? 'truck location' : 'last known truck location'}</button>}
              <button className="primary-button" disabled={lookup.state === 'loading'} type="submit">Find nearby garages</button>
              {locationError && <p role="status">{locationError}</p>}
              {replayMode && <p>Replay trucks use a simulated Ahmedabad depot. Enter other coordinates to search a different area.</p>}
              <p className="lookup-credit">Search coordinates are sent to Overpass. <a href="https://overpass.private.coffee/#privacy-policy" target="_blank" rel="noreferrer">Provider privacy policy</a></p>
            </form>}
        {fallback && <p className="state-notice neutral-notice" role="status">
          {lookup.message || 'No mapped garages were found nearby.'} Showing sample garages around the simulated Ahmedabad depot.
        </p>}
        {mode === 'live' && lookup.state === 'loading' && <p className="muted-copy" role="status">Searching nearby mapped garages…</p>}
      </Panel>
      <div className="service-workspace">
        <Panel title={showSamples ? 'Sample garages' : 'Nearby garages'} extra={service && <label className="matches-label"><input type="checkbox" checked={onlyMatches} onChange={event => setOnlyMatches(event.target.checked)} />Service matches only</label>}>
          {visible.length > 0 && <p className="panel-note">Straight-line distance from the {simulated ? 'simulated depot' : 'search origin'}.
            {!showSamples && ' Confirm service and eligibility with the garage.'}</p>}
          {!visible.length && <Empty>{options.length ? 'No garages list this service. Clear the service filter to see other options.'
            : lookup.state === 'ready' ? 'No mapped garages found nearby. Try a different location.'
              : mode === 'live' ? 'Search a location or browse sample garages.' : 'No sample garages match.'}</Empty>}
          <ul className="garage-list">
            {visible.map((garage, index) => (
              <li key={garage.id} className={`garage-card ${active?.id === garage.id ? 'selected' : ''}`}>
                <button type="button" className="garage-select" onClick={() => setSelected(garage.id)} aria-pressed={active?.id === garage.id}>
                  <span className="garage-number">{index + 1}</span><strong>{garage.name}</strong><span>{fmt(garage.distance, 1)} km</span>
                </button>
                <div className="garage-description">
                  <small>{showSamples ? `Sample garage · ${garage.address}` : garage.address || 'Address unavailable · OpenStreetMap listing'}</small>
                  <p>{garage.commercial === true ? showSamples ? 'Commercial trucks in this sample' : 'Commercial trucks listed in OpenStreetMap'
                    : garage.commercial === false ? 'Commercial vehicles excluded' : 'Commercial-truck capability unconfirmed'}</p>
                  <div className="garage-services"><Wrench size={15} />{garage.services.join(' · ')}</div>
                  {service && !garage.matches && <small>Confirm {service.toLowerCase()} capability with the garage.</small>}
                  {!showSamples && <div className="garage-actions">
                    <a className="text-link" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/${garage.id}`}>Source<ArrowUpRight size={14} /></a>
                    <a className="text-link" target="_blank" rel="noreferrer"
                      href={`https://www.google.com/maps/dir/?api=1&destination=${garage.point.lat},${garage.point.lon}`}>Directions<ArrowUpRight size={14} /></a>
                  </div>}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Street map" className="map-panel"
          extra={showSamples && <span className="badge muted">Sample garage pins</span>}>
          {origin ? <GarageMap origin={origin} originLabel={originLabel} garages={visible}
            selected={active?.id} select={setSelected} sample={showSamples} />
            : <Empty>Search a location to place the origin on the map.</Empty>}
        </Panel>
      </div>
    </>
  )
}
