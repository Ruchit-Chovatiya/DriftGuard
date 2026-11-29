import { useEffect, useState } from 'react'

const API = (import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '')).replace(/\/+$/, '')
export const REPLAY_MODE = !API
const POLL_MS = 2000
export async function getApi(path, signal) {
  const response = await fetch(`${API}${path}`, { signal, cache: 'no-store' })
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  return response.json()
}
export async function loadApiFleet(signal) {
  const [overview, vehicles, warnings] = await Promise.all([
    getApi('/api/overview', signal),
    getApi('/api/vehicles', signal),
    getApi('/api/early-warnings', signal),
  ])
  return { overview, vehicles: vehicles.vehicles || [], warnings: warnings.warnings || [] }
}

const EMPTY_REQUEST = { data: null, error: '', updated: null }

export function usePoll(load, enabled = !REPLAY_MODE) {
  const [state, setState] = useState(EMPTY_REQUEST)
  useEffect(() => {
    if (!enabled) return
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
  }, [load, enabled])
  return state.load === load ? state : EMPTY_REQUEST
}
