import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from './api'
import type { SiteSessionPause, SiteSessionView } from '../../server/types'

/**
 * The hybrid site timer, from the phone's side.
 *
 * The worker never "opens" the timer — arriving on a project checks them in
 * automatically, which stamps the arrival, and the banner then carries the
 * manual Start / Pause / End they tap as the shift goes. While the timer runs
 * the hook watches the device's position and reports it to the server, which
 * owns the geofence: it decides when the worker has left the project perimeter
 * and, if that goes unanswered, closes the visit and backdates its end.
 */

/**
 * Position reports are throttled: watchPosition can fire several times a minute
 * and the geofence only needs a fresh fix now and then.
 */
const PING_MIN_MS = 45_000
/** A slow beat so the banner stays honest even when the worker is standing still. */
const HEARTBEAT_MS = 60_000

export interface FieldSession {
  /** The visit to draw, or null when the worker is not checked in anywhere. */
  session: SiteSessionView | null
  /** True once the check-in call for the current project has settled. */
  ready: boolean
  /** True while a Start/Pause/End tap is in flight. */
  busy: boolean
  /** Live worked time, advanced locally between server replies. */
  workedMs: number
  /** The last action's failure, for the banner to show. */
  error: string | null
  /** Begin a fresh visit after the last one was ended. */
  checkIn: () => Promise<void>
  start: () => Promise<void>
  pause: (reason: SiteSessionPause) => Promise<void>
  resume: () => Promise<void>
  end: () => Promise<void>
}

export function useFieldSession(siteId: string | null): FieldSession {
  const [session, setSession] = useState<SiteSessionView | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const sessionRef = useRef<SiteSessionView | null>(null)
  const coordsRef = useRef<{ lat: number; lng: number } | null>(null)
  const lastPingRef = useRef(0)
  const snapshotRef = useRef(0)
  const checkedInRef = useRef<string | null>(null)
  const mountedRef = useRef(true)

  /** Adopt a server view and note when it was taken, for the live clock. */
  const sync = useCallback((next: SiteSessionView | null) => {
    snapshotRef.current = Date.now()
    sessionRef.current = next
    setSession(next)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Tick once a second so the worked clock moves without a server round trip.
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [])

  // Arrival. Runs whenever the worker's project changes; opening the same
  // project again resumes the visit rather than restarting the clock.
  useEffect(() => {
    if (!siteId) {
      checkedInRef.current = null
      return
    }
    if (checkedInRef.current === siteId) return
    checkedInRef.current = siteId
    let cancelled = false
    setReady(false)
    setError(null)
    void (async () => {
      try {
        const res = await api<{ session: SiteSessionView }>('/inspections/sessions/check-in', {
          method: 'POST',
          body: { siteId, latitude: coordsRef.current?.lat, longitude: coordsRef.current?.lng }
        })
        if (!cancelled) {
          sync(res.session)
          setReady(true)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not check you in.')
          setReady(true)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [siteId, sync])

  /** Check in again after a finished visit — the same call the arrival effect makes. */
  const checkIn = useCallback(async () => {
    if (!siteId) return
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ session: SiteSessionView }>('/inspections/sessions/check-in', {
        method: 'POST',
        body: { siteId, latitude: coordsRef.current?.lat, longitude: coordsRef.current?.lng }
      })
      sync(res.session)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check you in.')
    } finally {
      if (mountedRef.current) setBusy(false)
    }
  }, [siteId, sync])

  const ping = useCallback(async () => {
    const coords = coordsRef.current
    const current = sessionRef.current
    if (!coords || !current || current.status === 'closed') return
    const now = Date.now()
    if (now - lastPingRef.current < PING_MIN_MS) return
    lastPingRef.current = now
    try {
      const res = await api<{ session: SiteSessionView | null }>('/inspections/sessions/ping', {
        method: 'POST',
        body: { latitude: coords.lat, longitude: coords.lng }
      })
      if (mountedRef.current && res.session) sync(res.session)
    } catch {
      // A dropped ping is not fatal; the next position fixes it.
    }
  }, [sync])

  // Follow the device around and hand each fix to the server's geofence.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return
    const id = navigator.geolocation.watchPosition(
      (position) => {
        coordsRef.current = { lat: position.coords.latitude, lng: position.coords.longitude }
        void ping()
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 15_000 }
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [ping])

  // A slow heartbeat catches a server-side auto-close while the worker is still.
  useEffect(() => {
    const id = window.setInterval(() => {
      const current = sessionRef.current
      if (!current || current.status === 'closed') return
      void api<{ session: SiteSessionView | null }>('/inspections/sessions/active')
        .then((res) => {
          if (mountedRef.current && res.session) sync(res.session)
        })
        .catch(() => undefined)
    }, HEARTBEAT_MS)
    return () => window.clearInterval(id)
  }, [sync])

  const run = useCallback(
    async (action: 'start' | 'pause' | 'resume' | 'end', body?: Record<string, unknown>) => {
      setBusy(true)
      setError(null)
      try {
        const res = await api<{ session: SiteSessionView | null }>(`/inspections/sessions/${action}`, {
          method: 'POST',
          body
        })
        sync(res.session)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'That did not work. Try again.')
      } finally {
        if (mountedRef.current) setBusy(false)
      }
    },
    [sync]
  )

  const start = useCallback(() => run('start'), [run])
  const resume = useCallback(() => run('resume'), [run])
  const end = useCallback(() => run('end'), [run])
  const pause = useCallback((reason: SiteSessionPause) => run('pause', { reason }), [run])

  const workedMs = useMemo(() => {
    void tick
    const current = session
    if (!current) return 0
    if (current.status !== 'open') return current.workedMs
    // The server's figure is a snapshot; keep it moving while the timer runs.
    return current.workedMs + Math.max(0, Date.now() - snapshotRef.current)
  }, [session, tick])

  return { session, ready, busy, workedMs, error, checkIn, start, pause, resume, end }
}
