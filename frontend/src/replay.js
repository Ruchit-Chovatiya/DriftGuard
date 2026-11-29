import { useEffect, useMemo, useState } from 'react'

const REPLAY_URL = new URL(`${import.meta.env.BASE_URL}fleet-replay.json`, document.location.origin)
const CLOCK_KEY = 'driftguard-replay-step'

function loadStep(scenario, last) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CLOCK_KEY))
    if (saved?.scenario === scenario && Number.isInteger(saved.step)) return Math.max(0, Math.min(saved.step, last))
  } catch { /* Storage may be unavailable. */ }
  return 0
}

function fleetSnapshot({ frames, staleAfterSeconds }, step) {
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
    return { ...latest, data_status: age <= staleAfterSeconds ? 'RECENT' : 'STALE' }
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
    alerts: alerts.reverse(),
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
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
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
        if (data.source !== 'synthetic' || !data.frames?.length) throw new Error('The synthetic replay data is invalid.')
        if (!controller.signal.aborted) {
          setStep(loadStep(data.scenarioVersion, data.frames.length - 1))
          setReplay(data)
        }
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message)
      }
    }
    load()
    return () => controller.abort()
  }, [enabled])

  useEffect(() => {
    if (!playing || !frames || finished) return
    const timer = setTimeout(() => setStep(step + 1), 1000 / speed)
    return () => clearTimeout(timer)
  }, [playing, frames, step, finished, speed])

  useEffect(() => {
    if (!replay) return
    try {
      sessionStorage.setItem(CLOCK_KEY, JSON.stringify({ scenario: replay.scenarioVersion, step }))
    } catch { /* Replay still works without storage. */ }
  }, [replay, step])

  const data = useMemo(() => replay ? fleetSnapshot(replay, step) : null, [replay, step])
  function seek(nextStep) {
    setPlaying(false)
    setStep(nextStep)
  }
  function togglePlayback() {
    if (finished) setStep(0)
    setPlaying(finished || !playing)
  }
  return {
    data, error, frames, step, playing: playing && !finished, finished, speed, setSpeed,
    seek, togglePlayback, comparison: replay?.comparison, dropout: replay?.dropout,
    thresholds: replay?.thresholds, focusSensors: replay?.focusSensors, staleAfterSeconds: replay?.staleAfterSeconds,
  }
}
