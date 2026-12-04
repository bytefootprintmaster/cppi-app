import type { RequestHandler } from 'express'
import { HttpError } from './lib/http'
import { DEFAULT_PLAN } from './types'
import type { PlanKey, SessionUser } from './types'

/**
 * The three packaging phases, and which features each one unlocks.
 *
 * A feature is available on the phase it is defined at and every phase above it,
 * so the matrix is expressed once — as the *first* phase a feature appears on —
 * rather than repeated across the plans. That keeps `Growth` genuinely "Starter
 * plus these", which is how the phases are sold.
 *
 * The phases mirror the product spec:
 *   Starter — the field capture loop and a usable project view, plus invoicing.
 *   Growth  — the contractor portal (scopes, inbound email) and multi-project work.
 *   Pro     — the GIS/zoning map layers and the municipal forms library.
 */
export type FeatureKey =
  | 'projectView'
  | 'gpsLocate'
  | 'inspectorCheckIn'
  | 'siteTimer'
  | 'voiceNotes'
  | 'fileUploads'
  | 'invoicing'
  | 'sowBuilder'
  | 'inboundEmail'
  | 'multiProject'
  | 'fullScreenGis'
  | 'municipalForms'

/** The order the phases sit in, lowest to highest. */
export const PLAN_ORDER: PlanKey[] = ['starter', 'growth', 'pro']

/** One line per feature, for the packaging matrix shown in the admin UI. */
export const FEATURE_LABEL: Record<FeatureKey, string> = {
  projectView: 'Project view & dashboard',
  gpsLocate: 'GPS locate & check-in',
  inspectorCheckIn: 'Site inspector check-in',
  siteTimer: 'Hybrid site session timer',
  voiceNotes: 'Voice notes & transcription',
  fileUploads: 'File & photo uploads',
  invoicing: 'White-label invoicing',
  sowBuilder: 'Scope of Work builder',
  inboundEmail: 'Inbound project email',
  multiProject: 'Multi-project tracking',
  fullScreenGis: 'Full-screen GIS map & links',
  municipalForms: 'Municipal forms library & auto-fill'
}

export const PLAN_NAME: Record<PlanKey, string> = {
  starter: 'Starter',
  growth: 'Growth',
  pro: 'Pro'
}

/** One line per phase, for the pricing/admin surface. */
export const PLAN_TAGLINE: Record<PlanKey, string> = {
  starter: 'Field capture, photos and voice notes, a basic project view and white-label invoicing.',
  growth: 'Adds the contractor portal — scopes of work, inbound email — and multi-project tracking.',
  pro: 'Adds the full-screen GIS and zoning map layers and the municipal PDF library with auto-fill.'
}

/**
 * The phase each feature first appears on. Anything not listed here has no gate
 * and is available on every phase.
 */
const FEATURE_PLAN: Record<FeatureKey, PlanKey> = {
  projectView: 'starter',
  gpsLocate: 'starter',
  inspectorCheckIn: 'starter',
  siteTimer: 'starter',
  voiceNotes: 'starter',
  fileUploads: 'starter',
  invoicing: 'starter',
  sowBuilder: 'growth',
  inboundEmail: 'growth',
  multiProject: 'growth',
  fullScreenGis: 'pro',
  municipalForms: 'pro'
}

/** Every feature available on a given phase, lowest phase first. */
export function featuresFor(plan: PlanKey): FeatureKey[] {
  const ceiling = PLAN_ORDER.indexOf(plan)
  return (Object.keys(FEATURE_PLAN) as FeatureKey[]).filter(
    (feature) => PLAN_ORDER.indexOf(FEATURE_PLAN[feature]) <= ceiling
  )
}

/** The phase a workspace is on, defaulting to the fullest when unset. */
export function planOf(user: Pick<SessionUser, 'plan'>): PlanKey {
  return user.plan ?? DEFAULT_PLAN
}

/** True when the workspace's phase includes the feature. */
export function hasFeature(user: Pick<SessionUser, 'plan'>, feature: FeatureKey): boolean {
  return PLAN_ORDER.indexOf(planOf(user)) >= PLAN_ORDER.indexOf(FEATURE_PLAN[feature])
}

/**
 * Guard a route behind a phase. The error names the phase the feature arrives
 * on, so an upgrade prompt can be shown without hard-coding the plan ladder in
 * the client.
 */
export function assertFeature(user: Pick<SessionUser, 'plan'>, feature: FeatureKey): void {
  if (hasFeature(user, feature)) return
  const required = PLAN_NAME[FEATURE_PLAN[feature]]
  throw new HttpError(402, `This feature is part of the ${required} plan. Upgrade this workspace to use it.`)
}

/** Route middleware: refuse the request unless the workspace's phase includes it. */
export function requireFeature(feature: FeatureKey): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw new HttpError(401, 'Authentication required')
    assertFeature(req.user, feature)
    next()
  }
}

/**
 * The monthly ceiling on cloud (GPT) transcription minutes, by phase. The
 * on-device dictation path is unlimited on every phase — only the metered
 * server-side transcription is capped. `Infinity` means uncapped.
 */
export const TRANSCRIBE_MINUTES: Record<PlanKey, number> = {
  starter: 60,
  growth: 600,
  pro: Number.POSITIVE_INFINITY
}
