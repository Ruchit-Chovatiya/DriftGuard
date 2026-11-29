import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const streetTiles = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const attribution = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'

const latLng = ({ lat, lon }) => [lat, lon]

export default function GarageMap({ origin, originLabel, garages, selected, select, sample }) {
  const container = useRef(null)
  const map = useRef(null)
  const markers = useRef(new Map())
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    const instance = L.map(container.current, {
      scrollWheelZoom: false, zoomControl: true, zoomAnimation: false, fadeAnimation: false,
    })
    map.current = instance
    instance.attributionControl.setPrefix(false)
    let loadedTile = false
    L.tileLayer(streetTiles, { maxZoom: 19, attribution })
      .on('loading', () => { loadedTile = false })
      .on('tileload', () => { loadedTile = true; setUnavailable(false) })
      .on('tileerror', () => { if (!loadedTile) setUnavailable(true) })
      .addTo(instance)
    const resize = new ResizeObserver(() => instance.invalidateSize({ pan: false }))
    resize.observe(container.current)
    return () => { resize.disconnect(); instance.remove(); map.current = null }
  }, [])

  useEffect(() => {
    const instance = map.current
    const group = L.featureGroup().addTo(instance)
    const originIcon = L.divIcon({
      className: 'street-origin',
      html: '<span>◆</span>', iconSize: [26, 26], iconAnchor: [13, 13],
    })
    L.marker(latLng(origin), { icon: originIcon, keyboard: false, interactive: false, title: originLabel })
      .bindTooltip(originLabel, { permanent: true, direction: 'top', offset: [0, -12] }).addTo(group)
    const numbered = new Map()
    garages.forEach((garage, index) => {
      const text = `${index + 1}. ${garage.name}${sample ? ' (sample garage)' : ''}`
      const icon = L.divIcon({
        className: `street-pin ${sample ? 'sample-pin' : ''}`,
        html: String(index + 1), iconSize: [30, 30], iconAnchor: [15, 15],
      })
      const pin = L.marker(latLng(garage.point), { icon, title: text }).addTo(group)
      pin.on('click', () => select(garage.id))
      numbered.set(garage.id, pin)
    })
    markers.current = numbered
    instance.fitBounds(group.getBounds(), { paddingTopLeft: [54, 48], paddingBottomRight: [34, 32], maxZoom: 15, animate: false })
    numbered.forEach((pin, id) => {
      const element = pin.getElement()
      element.setAttribute('aria-label', pin.options.title)
      element.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        event.stopPropagation()
        select(id)
      })
    })
    return () => { group.remove(); markers.current = new Map() }
  }, [origin, originLabel, garages, select, sample])

  useEffect(() => {
    markers.current.forEach((marker, id) => {
      const active = id === selected
      marker.getElement().classList.toggle('selected', active)
      marker.getElement().setAttribute('aria-pressed', String(active))
      marker.setZIndexOffset(active ? 1000 : 0)
      if (active && !map.current.getBounds().contains(marker.getLatLng())) {
        map.current.panTo(marker.getLatLng(), { animate: false })
      }
    })
  }, [selected, garages, origin, originLabel, sample, select])

  return (
    <>
      <div className="street-map" ref={container} role="group" aria-label="Interactive street map of the origin and garages" />
      {unavailable && <p className="state-notice neutral-notice" role="status">Street map tiles are unavailable. You can still use the garage list.</p>}
      <p className="map-credit"><a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Report a map issue</a></p>
    </>
  )
}
