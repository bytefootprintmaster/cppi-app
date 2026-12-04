import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { T, getItem, putItem, queryAll, updateFields } from '../db'
import { HttpError, asyncHandler, optStr, str } from '../lib/http'
import { requireAuth } from '../auth'
import { requireFeature } from '../entitlements'
import { canWrite, requireSiteAccess } from '../services'
import { buildObjectKey, getObjectBytes, presignDownload, putObject } from '../s3'
import { analyzeForm, autoMap, fillFormBytes, type FieldAssignment, type FormAnalysis, type OntologyKey } from '../formFill'
import { knownPlaces, regionForPlace, resolvePlace, type PlaceMatch } from './regulations'
import type { AssetRecord, ProjectFactsRecord, RegulationRecord, RegulationKind, SiteRecord } from '../types'

/**
 * Municipal forms: the permit, zoning and compliance PDFs a town publishes, with
 * a project's knowledge-base facts written into them.
 *
 * The library itself is the `form`-kind slice of the regulations corpus the agent
 * has already ingested, keyed by jurisdiction — so a project reaches its forms
 * through the same `resolvePlace` the Regulations page uses. What this router
 * adds is the filling: it reads the project's facts, drafts the mapping onto a
 * form's real AcroForm fields, and writes a filled copy back as a project file.
 *
 * Filling is AcroForm-first and deliberately conservative. A field is only ever
 * written from a value the project actually holds; everything else is left blank
 * and reported, and a scanned form with no fields is refused rather than guessed
 * at. A person confirms the draft before it is filed.
 */
export const formsRouter = Router()

formsRouter.use(requireAuth)
// The municipal forms library and its auto-fill are a Pro capability.
formsRouter.use(requireFeature('municipalForms'))

/** Tag every filled form carries, so it is findable in the project's files. */
const FORM_TAG = 'municipal form'

const nowIso = () => new Date().toISOString()

/** The free-text facts a project holds for a form. Kept in one row per project. */
const FACT_FIELDS = ['owner', 'rollNumber', 'legalDescription', 'zoning', 'scopeMetrics', 'notes'] as const
type FactField = (typeof FACT_FIELDS)[number]

const FACT_MAX = 4000

/* --------------------------- place resolution --------------------------- */

/**
 * Which jurisdiction's forms apply to a project: the town it sits in, and the
 * upper-tier region above it when one has a corpus. Returns the same `PlaceMatch`
 * shape the Regulations page works with.
 */
async function sitePlaces(site: SiteRecord): Promise<{ local: PlaceMatch | null; region: PlaceMatch | null }> {
  const metas = await knownPlaces()
  const local = resolvePlace(site, metas)
  const region = local ? regionForPlace(local.place, metas) : null
  return { local, region }
}

/* ------------------------------- forms list ------------------------------ */

/** One form as the library lists it, joined with the jurisdiction it belongs to. */
interface MunicipalForm {
  place: string
  placeName: string
  tier: 'local' | 'regional'
  docId: string
  title: string
  kind: RegulationKind
  sourceUrl: string
  sourceType: 'page' | 'document'
  contentType?: string
  bytes?: number
  retrievedAt?: string
  /** True when the entry is a real PDF whose AcroForm fields can be filled. */
  fillable: boolean
}

const FORM_NAMES: Record<string, string> = {
  '#docId': 'docId',
  '#title': 'title',
  '#kind': 'kind',
  '#sourceUrl': 'sourceUrl',
  '#sourceType': 'sourceType',
  '#contentType': 'contentType',
  '#bytes': 'bytes',
  '#retrievedAt': 'retrievedAt',
  '#fileKey': 'fileKey'
}

/** A document row as projected for the list, including the S3 key we must not leak. */
interface FormRow {
  docId: string
  title: string
  kind: RegulationKind
  sourceUrl: string
  sourceType: 'page' | 'document'
  contentType?: string
  bytes?: number
  retrievedAt?: string
  fileKey?: string
}

/** The `form`-kind documents published by one jurisdiction. */
async function formsForPlace(target: PlaceMatch, tier: 'local' | 'regional'): Promise<MunicipalForm[]> {
  const rows = await queryAll<FormRow>(T.regulations, {
    KeyConditionExpression: '#place = :p',
    FilterExpression: '#kind = :k',
    ProjectionExpression: Object.keys(FORM_NAMES).join(', '),
    ExpressionAttributeNames: { ...FORM_NAMES, '#place': 'place' },
    ExpressionAttributeValues: { ':p': target.place, ':k': 'form' }
  })
  return rows
    .map((row) => ({
      place: target.place,
      placeName: target.placeName,
      tier,
      docId: row.docId,
      title: row.title,
      kind: row.kind,
      sourceUrl: row.sourceUrl,
      sourceType: row.sourceType,
      contentType: row.contentType,
      bytes: row.bytes,
      retrievedAt: row.retrievedAt,
      fillable: row.sourceType === 'document' && Boolean(row.fileKey)
    }))
    .sort((a, b) => a.title.localeCompare(b.title))
}

/* ----------------------------- project facts ----------------------------- */

function loadFacts(siteId: string): Promise<ProjectFactsRecord | undefined> {
  return getItem<ProjectFactsRecord>(T.projectFacts, { siteId })
}

/** The values auto-fill draws on: the project's address and the facts it holds. */
function buildOntology(site: SiteRecord, facts?: ProjectFactsRecord): Partial<Record<OntologyKey, string>> {
  const pick = (value?: string) => {
    const trimmed = (value ?? '').trim()
    return trimmed || undefined
  }
  return {
    owner: pick(facts?.owner),
    rollNumber: pick(facts?.rollNumber),
    legalDescription: pick(facts?.legalDescription),
    zoning: pick(facts?.zoning),
    scopeMetrics: pick(facts?.scopeMetrics),
    address: pick(site.address),
    city: pick(site.city),
    region: pick(site.region),
    postalCode: pick(site.postalCode),
    country: pick(site.country),
    projectName: pick(site.name),
    projectCode: pick(site.code)
  }
}

/* ------------------------------- the form -------------------------------- */

/** Load the one regulation a caller asked to fill, refusing anything unfillable. */
async function requireFormDoc(placeInput: unknown, docIdInput: unknown): Promise<{ place: string; doc: RegulationRecord }> {
  const place = str(placeInput, 'place', 100)
  const docId = str(docIdInput, 'docId', 400)
  const doc = await getItem<RegulationRecord>(T.regulations, { place, docId })
  if (!doc) throw new HttpError(404, 'That form is not in the library')
  if (doc.sourceType !== 'document' || !doc.fileKey) {
    throw new HttpError(400, 'That entry is a web page, not a fillable PDF')
  }
  return { place, doc }
}

/** Read the assignments a client sends back, or undefined to auto-map instead. */
function parseAssignments(value: unknown): FieldAssignment[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value)) throw new HttpError(400, '"assignments" must be a list')
  const out: FieldAssignment[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') throw new HttpError(400, 'Each assignment must be an object')
    const record = entry as Record<string, unknown>
    const name = str(record.name, 'assignment.name', 400)
    const val = str(record.value, 'assignment.value', FACT_MAX)
    const key = typeof record.key === 'string' && record.key ? (record.key as OntologyKey) : 'owner'
    out.push({ name, key, value: val })
  }
  return out
}

/** A file name for the filled copy, so the original title is still recognisable. */
function filledName(doc: RegulationRecord): string {
  const base = (doc.fileKey ?? '').split('/').pop() || doc.title || 'form'
  const stem = base.replace(/\.pdf$/i, '')
  return `${stem.slice(0, 120)} (filled).pdf`
}

/* -------------------------------- routes --------------------------------- */

/**
 * Everything a project's Municipal forms tab needs in one call: which
 * jurisdiction it resolves to, the facts held, the ontology auto-fill will use,
 * and the forms themselves.
 */
formsRouter.get('/sites/:siteId', asyncHandler(async (req, res) => {
  const site = await requireSiteAccess(req.user!, req.params.siteId)
  const facts = (await loadFacts(site.siteId)) ?? null
  const { local, region } = await sitePlaces(site)

  const forms: MunicipalForm[] = []
  if (local) forms.push(...(await formsForPlace(local, 'local')))
  if (region) forms.push(...(await formsForPlace(region, 'regional')))

  res.json({
    siteId: site.siteId,
    siteName: site.name,
    place: local?.place ?? null,
    placeName: local?.placeName ?? null,
    region: region ? { place: region.place, placeName: region.placeName } : null,
    facts,
    ontology: buildOntology(site, facts ?? undefined),
    forms
  })
}))

/** Save the project's knowledge-base facts. An empty field clears it. */
formsRouter.put('/sites/:siteId/facts', asyncHandler(async (req, res) => {
  const user = req.user!
  if (!canWrite(user)) throw new HttpError(403, 'You do not have permission to edit this project')
  const site = await requireSiteAccess(user, req.params.siteId)

  const body = (req.body ?? {}) as Record<string, unknown>
  const record: ProjectFactsRecord = {
    siteId: site.siteId,
    orgId: site.orgId ?? user.orgId,
    updatedBy: user.userId,
    updatedAt: nowIso()
  }
  for (const field of FACT_FIELDS) {
    const value = optStr(body[field], FACT_MAX)
    if (value !== undefined) record[field as FactField] = value
  }

  // putItem overwrites the whole row, so a field left out of the body is cleared
  // rather than silently kept — the editor always sends every field it shows.
  await putItem(T.projectFacts, record)
  res.json({ facts: record, ontology: buildOntology(site, record) })
}))

/**
 * Read a form's fields and draft the mapping from the project's facts onto them.
 * Nothing is written here: the caller shows the draft, then confirms the fill.
 * A flat (scanned) form reports `flat: true` and an empty draft.
 */
formsRouter.post('/sites/:siteId/analyze', asyncHandler(async (req, res) => {
  const site = await requireSiteAccess(req.user!, req.params.siteId)
  const body = (req.body ?? {}) as Record<string, unknown>
  const { place, doc } = await requireFormDoc(body.place, body.docId)
  const facts = await loadFacts(site.siteId)
  const ontology = buildOntology(site, facts)

  let analysis: FormAnalysis
  try {
    analysis = await analyzeForm(await getObjectBytes(doc.fileKey!))
  } catch {
    throw new HttpError(400, 'That PDF could not be read as a fillable form')
  }

  res.json({
    place,
    docId: doc.docId,
    title: doc.title,
    analysis,
    assignments: autoMap(analysis.fields, ontology),
    ontology
  })
}))

/**
 * Fill a form and file the result as a project file. The assignments are the
 * draft the client confirmed; with none supplied, the mapping is computed again
 * from the facts. The filled copy is left as a fillable PDF and returned with a
 * short-lived download link.
 */
formsRouter.post('/sites/:siteId/fill', asyncHandler(async (req, res) => {
  const user = req.user!
  if (!canWrite(user)) throw new HttpError(403, 'You do not have permission to add files to this project')
  const site = await requireSiteAccess(user, req.params.siteId)
  const body = (req.body ?? {}) as Record<string, unknown>
  const { place, doc } = await requireFormDoc(body.place, body.docId)
  const facts = await loadFacts(site.siteId)
  const ontology = buildOntology(site, facts)

  const bytes = await getObjectBytes(doc.fileKey!)
  let assignments = parseAssignments(body.assignments)
  if (!assignments) {
    const analysis = await analyzeForm(bytes)
    assignments = autoMap(analysis.fields, ontology)
  }
  if (assignments.length === 0) {
    throw new HttpError(400, 'Nothing could be matched to fill — this form may be a scan with no fillable fields')
  }

  const outcome = await fillFormBytes(bytes, assignments)
  const name = filledName(doc)
  const s3Key = buildObjectKey(site.siteId, 'document', name)
  await putObject(s3Key, outcome.bytes, 'application/pdf')

  const at = nowIso()
  const asset: AssetRecord = {
    siteId: site.siteId,
    assetId: randomUUID(),
    name,
    type: 'document',
    category: 'permit',
    s3Key,
    contentType: 'application/pdf',
    size: outcome.bytes.length,
    tags: [FORM_TAG, place],
    uploadedBy: user.userId,
    uploadedByName: user.name,
    uploadedAt: at
  }
  await putItem(T.assets, asset)
  await updateFields(T.sites, { siteId: site.siteId }, { updatedAt: at })

  res.json({
    asset: { assetId: asset.assetId, name: asset.name, size: asset.size, uploadedAt: at },
    url: await presignDownload(s3Key, 900, name),
    filled: outcome.filled,
    skipped: outcome.skipped
  })
}))
