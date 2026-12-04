/**
 * Site sessions — the field worker's visit to one project.
 *
 * A visit begins the moment the field screen opens on a project: that automatic
 * *check-in* stamps the arrival. The worker then runs the shift with a manual
 * Start/End timer (with an optional pause for lunch or a break), and the server
 * watches the phone's position so a forgotten visit is closed on its own:
 *
 *   - leave the project perimeter (75 m) and the away clock starts;
 *   - stay away for the prompt window and the worker is asked if they are on a
 *     break or finished;
 *   - leave that unanswered long enough and the visit is closed, backdated to
 *     the moment they actually left, and flagged "Auto-closed (Left Site)".
 *
 * States run `checked_in → open ⇄ paused → closed`. All figures the screen shows
 * (worked time, away, prompt) are derived here so the phone and the office never
 * add a break up two different ways.
 */

import { randomUUID } from 'node:crypto'
import { T, getItem, putItem, queryAll } from './db'
import { HttpError } from './lib/http'
import { orgIdOf } from './services'
import type {
  SessionUser,
  SiteRecord,
  SiteSessionEndReason,
  SiteSessionPause,
  SiteSessionRecord,
  SiteSessionView
} from './types'

/** Beyond this many metres the device is off the project. Midpoint of 50–100 m. */
export const PERIMETER_M = 75
/** Away this long raises the "on a break or done?" prompt. Inside the 5–10 min band. */
export const AWAY_PROMPT_MS = 8 * 60 * 1000
/** An unanswered prompt past this closes the visit on the worker's behalf. */
export const AUTO_CLOSE_MS = 60 * 60 * 1000

const nowIso = () => new Date().toISOString()

/** Great-circle distance in metres between two points, good enough for a geofence. */
export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(bLat - aLat)
  const dLng = toRad(bLng - aLng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))))
}

/** Replace a session row. `putItem` overwrites the whole item, so fields left out
 * of `record` (a cleared `awaySince`, say) are genuinely removed. */
async function save(record: SiteSessionRecord): Promise<SiteSessionRecord> {
  await putItem(T.siteSessions, record)
  return record
}

/**
 * The visit a worker currently has in progress, if any.
 *
 * A worker has at most one open visit at a time — checking in elsewhere closes
 * the previous one — so this reads the worker's own partition and keeps the
 * newest row that is not yet closed. That partition stays small (a handful of
 * visits per worker), so the read is cheap.
 */
export async function activeSession(userId: string): Promise<SiteSessionRecord | undefined> {
  const rows = await queryAll<SiteSessionRecord>(T.siteSessions, {
    KeyConditionExpression: 'userId = :u',
    ExpressionAttributeValues: { ':u': userId }
  })
  return rows
    .filter((row) => row.status !== 'closed')
    .sort((a, b) => b.checkinAt.localeCompare(a.checkinAt))[0]
}

async function requireActiveSession(userId: string): Promise<SiteSessionRecord> {
  const record = await activeSession(userId)
  if (!record) throw new HttpError(409, 'You are not checked in at a project')
  return record
}

/** Worked milliseconds so far, breaks excluded. Zero until the timer is started. */
function workedMs(record: SiteSessionRecord, now: number): number {
  if (!record.startedAt) return 0
  const start = Date.parse(record.startedAt)
  if (Number.isNaN(start)) return 0
  const end = record.endedAt ? Date.parse(record.endedAt) : now
  let total = end - start
  total -= record.pausedMs ?? 0
  // A pause still running at the moment we look has to be subtracted too.
  if (record.status === 'paused' && record.pausedAt) {
    const paused = Date.parse(record.pausedAt)
    if (!Number.isNaN(paused)) total -= now - paused
  }
  return Math.max(0, total)
}

/** The stored row plus the figures the timer shows, ready for the field screen. */
export function toView(record: SiteSessionRecord, now = Date.now()): SiteSessionView {
  const live = record.status !== 'closed'
  const prompt = live && Boolean(record.promptSince)
  return {
    sessionId: record.sessionId,
    siteId: record.siteId,
    siteName: record.siteName,
    status: record.status,
    checkinAt: record.checkinAt,
    startedAt: record.startedAt,
    pauseReason: record.pauseReason,
    pausedAt: record.pausedAt,
    endedAt: record.endedAt,
    endReason: record.endReason,
    autoClosed: record.autoClosed,
    workedMs: workedMs(record, now),
    away: live && Boolean(record.awaySince),
    prompt,
    promptSince: live ? record.promptSince : undefined,
    autoCloseAt:
      prompt && record.promptSince
        ? new Date(Date.parse(record.promptSince) + AUTO_CLOSE_MS).toISOString()
        : undefined
  }
}

/** Close a visit, freezing any running pause and stamping how it ended. */
async function closeSession(
  record: SiteSessionRecord,
  reason: SiteSessionEndReason,
  endedAt?: string
): Promise<SiteSessionRecord> {
  const now = nowIso()
  const end = endedAt ?? now
  let pausedMs = record.pausedMs
  if (record.status === 'paused' && record.pausedAt) {
    const paused = Date.parse(record.pausedAt)
    const endMs = Date.parse(end)
    if (!Number.isNaN(paused) && !Number.isNaN(endMs)) {
      pausedMs = (pausedMs ?? 0) + Math.max(0, endMs - paused)
    }
  }
  const { pauseReason: _reason, pausedAt: _paused, ...rest } = record
  return save({
    ...rest,
    status: 'closed',
    pausedMs,
    endedAt: end,
    endReason: reason,
    autoClosed: reason === 'auto_left_site',
    updatedAt: now
  })
}

/* ------------------------------ check in / out ------------------------------ */

export interface CheckInParams {
  site: SiteRecord
  lat?: number
  lng?: number
}

/**
 * Arrival. Called the moment the field screen opens on a project.
 *
 * Reopening the screen at the same project resumes the visit rather than
 * restarting the clock; arriving at a different project first closes the visit
 * the worker forgot to end and marks it "Auto-closed (Left Site)".
 */
export async function checkIn(user: SessionUser, params: CheckInParams): Promise<SiteSessionRecord> {
  const now = nowIso()
  const existing = await activeSession(user.userId)
  if (existing && existing.siteId === params.site.siteId) return existing
  if (existing) {
    await closeSession(existing, 'auto_left_site', now)
  }

  const record: SiteSessionRecord = {
    userId: user.userId,
    sessionId: randomUUID(),
    orgId: orgIdOf(user),
    siteId: params.site.siteId,
    siteName: params.site.name,
    status: 'checked_in',
    checkinAt: now,
    arrivalLat: params.lat,
    arrivalLng: params.lng,
    updatedAt: now
  }
  return save(record)
}

/** Start the timer — or resume it if the worker taps Start while paused. */
export async function startSession(user: SessionUser): Promise<SiteSessionRecord> {
  const record = await requireActiveSession(user.userId)
  if (record.status === 'open') return record
  if (record.status === 'paused') return resumeSession(user)
  const now = nowIso()
  return save({ ...record, status: 'open', startedAt: record.startedAt ?? now, updatedAt: now })
}

/** Pause for lunch or a break. Pausing also clears any away/prompt state. */
export async function pauseSession(user: SessionUser, reason: SiteSessionPause): Promise<SiteSessionRecord> {
  const record = await requireActiveSession(user.userId)
  if (record.status === 'paused') return record
  if (record.status !== 'open') throw new HttpError(409, 'Start the timer before pausing it')
  const now = nowIso()
  const { awaySince: _away, promptSince: _prompt, ...rest } = record
  return save({ ...rest, status: 'paused', pauseReason: reason, pausedAt: now, updatedAt: now })
}

/** Resume after a pause, banking the time that was spent on the break. */
export async function resumeSession(user: SessionUser): Promise<SiteSessionRecord> {
  const record = await requireActiveSession(user.userId)
  if (record.status !== 'paused' || !record.pausedAt) return record
  const now = Date.now()
  const paused = Date.parse(record.pausedAt)
  const extra = Number.isNaN(paused) ? 0 : Math.max(0, now - paused)
  const { pauseReason: _reason, pausedAt: _paused, ...rest } = record
  return save({
    ...rest,
    status: 'open',
    pausedMs: (record.pausedMs ?? 0) + extra,
    updatedAt: new Date(now).toISOString()
  })
}

/** End the visit by hand. */
export async function endSession(user: SessionUser): Promise<SiteSessionRecord> {
  const record = await requireActiveSession(user.userId)
  return closeSession(record, 'manual')
}

/* -------------------------------- geofence -------------------------------- */

/**
 * Fold the clock into a session before it is shown: an away-stretch left
 * unanswered past the grace window closes the visit, backdated to the moment
 * the worker actually left the perimeter.
 */
async function applyAutoClose(record: SiteSessionRecord, now = Date.now()): Promise<SiteSessionRecord> {
  if (record.status === 'closed' || !record.promptSince) return record
  const raised = Date.parse(record.promptSince)
  if (Number.isNaN(raised) || now - raised < AUTO_CLOSE_MS) return record
  const exited = record.awaySince ?? record.promptSince
  return closeSession(record, 'auto_left_site', exited)
}

/**
 * Update the away/prompt state from a fresh position. Off the project the away
 * clock runs (and raises the prompt after the window); back inside, both flags
 * are cleared so the worker is simply on site again.
 */
async function applyGeofence(record: SiteSessionRecord, distance: number, now = Date.now()): Promise<SiteSessionRecord> {
  if (distance <= PERIMETER_M) {
    if (!record.awaySince && !record.promptSince) return record
    const { awaySince: _away, promptSince: _prompt, ...rest } = record
    return save({ ...rest, updatedAt: nowIso() })
  }

  const awaySince = record.awaySince ?? nowIso()
  let promptSince = record.promptSince
  if (!promptSince) {
    const awayFor = now - Date.parse(awaySince)
    if (!Number.isNaN(awayFor) && awayFor >= AWAY_PROMPT_MS) promptSince = nowIso()
  }
  if (awaySince === record.awaySince && promptSince === record.promptSince) return record
  return save({ ...record, awaySince, promptSince, updatedAt: nowIso() })
}

/**
 * Report where the device is. Only a running (`open`) visit is fenced — a bare
 * check-in never nags, and a worker on a pause is presumed to be on a break.
 */
export async function recordPing(
  user: SessionUser,
  lat: number,
  lng: number
): Promise<SiteSessionView | null> {
  const record = await activeSession(user.userId)
  if (!record) return null

  if (record.status !== 'open') return toView(await applyAutoClose(record))

  const site = await getItem<SiteRecord>(T.sites, { siteId: record.siteId })
  if (!site || typeof site.lat !== 'number' || typeof site.lng !== 'number') {
    return toView(record)
  }

  const distance = distanceMeters(lat, lng, site.lat, site.lng)
  const fenced = await applyGeofence(record, distance)
  return toView(await applyAutoClose(fenced))
}

/** The visit to draw in the banner, with any auto-close already folded in. */
export async function activeSessionView(user: SessionUser): Promise<SiteSessionView | null> {
  const record = await activeSession(user.userId)
  if (!record) return null
  return toView(await applyAutoClose(record))
}
