import { useEffect, useMemo, useState } from 'react'

const REPLAY_URL = new URL('fleet-replay.json', new URL(import.meta.env.BASE_URL, document.baseURI))

function fleetSnapshot(frames, step) {
  const histories = new Map()
  const alerts = []
  const now = Date.parse(frames[step].timestamp)

  for (const frame of frames.slice(0, step + 1)) {
    for (const event of frame.health) {
      if (!histories.has(event.asset_id)) histories.set(event.asset_id, [])
      histories.get(event.asset_id).push(event)
    }
    alerts.push(...frame.alerts)
  }

  const vehicles = Array.from(histories.values(), history => {
    const latest = history.at(-1)
    const age = (now - Date.parse(latest.timestamp)) / 1000
    return { ...latest, data_status: age <= 15 ? 'RECENT' : 'STALE' }
  })
  const warnings = vehicles.flatMap(vehicle =>
    vehicle.data_status === 'RECENT'
      ? vehicle.early_warnings.map(warning => ({ ...warning, timestamp: vehicle.timestamp }))
      : []
  ).sort((left, right) => left.estimated_seconds_to_warning - right.estimated_seconds_to_warning)
  const scores = vehicles.map(vehicle => vehicle.health_score).filter(Number.isFinite)
  return {
    histories,
    vehicles,
    warnings,
    alerts: alerts.slice(-30).reverse(),
    overview: {
      total_vehicles: vehicles.length,
      healthy_vehicles: vehicles.filter(vehicle => vehicle.risk_level === 'NORMAL').length,
      warning_vehicles: vehicles.filter(vehicle => vehicle.risk_level === 'WARNING').length,
      critical_vehicles: vehicles.filter(vehicle => vehicle.risk_level === 'CRITICAL').length,
      average_health_score: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
      total_health_records: Array.from(histories.values()).reduce((sum, history) => sum + history.length, 0),
      total_alert_events: alerts.length,
    },
  }
}

export function useFleetReplay(enabled) {
  const [replay, setReplay] = useState(null)
  const [error, setError] = useState('')
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(true)
  const frames = replay?.frames
  const finished = !!frames && step === frames.length - 1

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(REPLAY_URL, { signal: controller.signal })
        if (!response.ok) throw new Error('Could not load the fleet replay.')
        const data = await response.json()
        if (!data.frames?.length) throw new Error('Fleet replay contains no frames.')
        if (!controller.signal.aborted) setReplay(data)
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message)
      }
    }
    load()
    return () => controller.abort()
  }, [enabled])

  useEffect(() => {
    if (!playing || !frames || finished) return
    const timer = setTimeout(() => setStep(step + 1), 1000)
    return () => clearTimeout(timer)
  }, [playing, frames, step, finished])

  const data = useMemo(() => frames ? fleetSnapshot(frames, step) : null, [frames, step])
  const restart = () => {
    setStep(0)
    setPlaying(true)
  }
  return { data, error, frames, step, playing, finished, setPlaying, restart, comparison: replay?.comparison }
}
