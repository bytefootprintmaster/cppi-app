import { Router } from 'express'
import type { RequestHandler } from 'express'
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { T, getItem, putItem, queryAll, updateFields } from '../db'
import { HttpError, asyncHandler } from '../lib/http'
import { requireAuth } from '../auth'
import { hasFeature, requireFeature } from '../entitlements'
import { canWrite, requireSiteAccess } from '../services'
import { assertWithinLimit, bumpOrgCounter, getOrg, type LimitKind } from '../orgs'
import { buildObjectKey, putObject } from '../s3'
import { env } from '../env'
import { DEFAULT_ORG_ID, DEFAULT_PLAN } from '../types'
import type {
  AssetRecord,
  AssetType,
  InboundAttachment,
  InboundEmailRecord,
  RemarkRecord,
  SiteRecord
} from '../types'

/**
 * Inbound project email.
 *
 * Every project has an alias (e.g. `p-1a2b3c4d@inbox.cppimi.com`). Mail sent to
 * it is delivered by an inbound-parse provider to the webhook below, resolved to
 * the project, filed as project files, and written as a remark so the message
 * joins the project's activity. The per-project view lists what has arrived.
 *
 * The webhook is the one unauthenticated route in the app. It is authenticated
 * by a shared secret the provider is configured to send, and it only ever writes
 * files and a remark against a project whose alias the sender already knew.
 */
export const inboundRouter = Router()
inboundRouter.use(requireAuth)
// Inbound project email is a Growth capability.
inboundRouter.use(requireFeature('inboundEmail'))

const nowIso = () => new Date().toISOString()

/** Tag every file that arrived by email, so it is findable in the project files. */
const EMAIL_FILE_TAG = 'email'
/** What an email-filed asset records as its uploader (no human uploaded it). */
const EMAIL_UPLOADER = 'email'

const MAX_ATTACHMENTS = 25
const MAX_TEXT = 20000

/* -------------------------------- the alias ------------------------------- */

/**
 * A fresh alias for a project. The random token keeps one project's address from
 * being found by guessing another's, and the `p-` prefix keeps the local part
 * from colliding with a real mailbox on the domain.
 */
export function newInboundAlias(): string {
  const token = randomUUID().replace(/-/g, '').slice(0, 12)
  return `p-${token}@${env.INBOUND_EMAIL_DOMAIN}`
}

/** The project's alias, generated and saved the first time it is needed. */
export async function ensureInboundAlias(site: SiteRecord): Promise<string> {
  if (site.inboundAlias) return site.inboundAlias
  const alias = newInboundAlias()
  await updateFields(T.sites, { siteId: site.siteId }, { inboundAlias: alias })
  site.inboundAlias = alias
  return alias
}

/** Resolve an incoming recipient to the project that owns the alias. */
async function findSiteByAlias(alias: string): Promise<SiteRecord | undefined> {
  const rows = await queryAll<SiteRecord>(T.sites, {
    IndexName: 'inbound-index',
    KeyConditionExpression: 'inboundAlias = :a',
    ExpressionAttributeValues: { ':a': alias }
  })
  return rows[0]
}

/** The bare address out of a `Name <addr>` recipient. Lower-cased for comparison. */
function addressOf(value: string): string {
  const match = value.match(/<([^>]+)>/)
  return (match ? match[1] : value).trim().toLowerCase()
}

/* ------------------------------ the payload ------------------------------- */

/** One attachment read off the webhook: the name, its type and the raw bytes. */
interface ParsedAttachment {
  name: string
  contentType: string
  bytes: Buffer
}

interface ParsedEmail {
  to: string
  from: string
  fromName?: string
  subject?: string
  text?: string
  messageId?: string
  attachments: ParsedAttachment[]
}

/** The first present value among the key spellings a provider might use. */
function pick(body: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    const value = body[key]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return undefined
}

/** A trimmed, bounded string, or undefined when the value is absent or blank. */
function readText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const v = value.trim()
  return v ? v.slice(0, max) : undefined
}

/** Read the attachment list, accepting the common provider field spellings. */
function readAttachments(value: unknown): ParsedAttachment[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new HttpError(400, '"attachments" must be a list')
  if (value.length > MAX_ATTACHMENTS) {
    throw new HttpError(400, `An email may carry at most ${MAX_ATTACHMENTS} attachments`)
  }
  const out: ParsedAttachment[] = []
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue
    const row = raw as Record<string, unknown>
    const name = readText(pick(row, 'name', 'Name', 'filename', 'FileName'), 240)
    const content = pick(row, 'content', 'Content', 'data', 'ContentBase64')
    // An attachment with no name or no content is skipped rather than filed unnamed.
    if (!name || typeof content !== 'string' || !content) continue
    const contentType = readText(pick(row, 'contentType', 'ContentType', 'type'), 160) ?? 'application/octet-stream'
    out.push({ name, contentType, bytes: Buffer.from(content, 'base64') })
  }
  return out
}

/** Pull the fields the portal cares about out of a provider's payload. */
function parseEmail(body: Record<string, unknown>): ParsedEmail {
  const to = readText(pick(body, 'to', 'To', 'ToFull', 'recipient'), 320)
  const from = readText(pick(body, 'from', 'From', 'FromFull', 'sender'), 320)
  if (!to) throw new HttpError(400, '"to" is required')
  if (!from) throw new HttpError(400, '"from" is required')
  return {
    to,
    from,
    fromName: readText(pick(body, 'fromName', 'FromName', 'from_name'), 160),
    subject: readText(pick(body, 'subject', 'Subject'), 400),
    text: readText(pick(body, 'text', 'TextBody', 'body', 'Body'), MAX_TEXT),
    messageId: readText(pick(body, 'messageId', 'MessageID', 'MessageId', 'id'), 400),
    attachments: readAttachments(pick(body, 'attachments', 'Attachments'))
  }
}

/**
 * A stable row id for a message. Derived from the provider's message id so a
 * redelivery of the same message updates one row; random when the provider sent
 * none, which is the best that can be done without a stable id to key on.
 */
function emailIdFor(messageId: string | undefined): string {
  if (!messageId) return randomUUID()
  return createHash('sha1').update(messageId).digest('hex').slice(0, 32)
}

/* -------------------------------- webhook --------------------------------- */

/** True when the request carries the shared secret the provider was given. */
function authorized(req: { headers: Record<string, unknown> }): boolean {
  const expected = env.INBOUND_EMAIL_SECRET
  if (!expected) return false
  const provided = String(req.headers['x-cppi-inbound-secret'] ?? '')
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b)
}

/**
 * Receive one parsed inbound message from the provider, file it against the
 * project its alias names, and record it. Mounted ahead of the JSON body parser
 * (with a larger limit for attachments) and ahead of authentication, because
 * the provider has no session.
 */
export const inboundWebhook: RequestHandler = asyncHandler(async (req, res) => {
  if (!env.INBOUND_EMAIL_SECRET) {
    throw new HttpError(503, 'Inbound email is not configured on this server')
  }
  if (!authorized(req)) throw new HttpError(401, 'Invalid inbound email secret')

  const body = (req.body ?? {}) as Record<string, unknown>
  const email = parseEmail(body)
  const alias = addressOf(email.to)
  const from = addressOf(email.from)

  const site = await findSiteByAlias(alias)
  if (!site) throw new HttpError(404, `No project is listening at ${alias}`)

  // The workspace's phase decides whether inbound email is entitled at all.
  const orgId = site.orgId ?? DEFAULT_ORG_ID
  const org = await getOrg(orgId)
  if (!hasFeature({ plan: org?.plan ?? DEFAULT_PLAN }, 'inboundEmail')) {
    throw new HttpError(402, 'This workspace plan does not include inbound project email')
  }

  // A provider retry of a message already filed is acknowledged, not re-filed.
  const emailId = emailIdFor(email.messageId)
  const existing = await getItem<InboundEmailRecord>(T.inboundEmails, { siteId: site.siteId, emailId })
  if (existing) {
    res.json({ ok: true, duplicate: true, siteId: site.siteId, emailId, filed: existing.attachments.length })
    return
  }

  const receivedAt = nowIso()
  const filed: InboundAttachment[] = []
  const skipped: Array<{ name: string; reason: string }> = []

  for (const attachment of email.attachments) {
    const kind: AssetType = attachment.contentType.startsWith('image/') ? 'image' : 'document'
    const limitKind: LimitKind = kind === 'image' ? 'images' : 'docs'
    try {
      // A file that would take the workspace over its storage cap is skipped
      // rather than sinking the whole message; the message is still recorded.
      await assertWithinLimit(orgId, limitKind)
    } catch (err) {
      skipped.push({ name: attachment.name, reason: err instanceof Error ? err.message : 'Workspace limit reached' })
      continue
    }

    const s3Key = buildObjectKey(site.siteId, kind, attachment.name)
    await putObject(s3Key, attachment.bytes, attachment.contentType)

    const asset: AssetRecord = {
      siteId: site.siteId,
      assetId: randomUUID(),
      name: attachment.name,
      type: kind,
      category: 'other',
      s3Key,
      contentType: attachment.contentType,
      size: attachment.bytes.length,
      tags: [EMAIL_FILE_TAG, from],
      uploadedBy: EMAIL_UPLOADER,
      uploadedByName: email.fromName ? `${email.fromName} (email)` : `${from} (email)`,
      uploadedAt: receivedAt
    }
    await putItem(T.assets, asset)
    await bumpOrgCounter(orgId, limitKind)
    filed.push({
      name: attachment.name,
      contentType: attachment.contentType,
      size: attachment.bytes.length,
      s3Key,
      assetId: asset.assetId
    })
  }

  // The message body joins the project as a remark, so it shows up in the
  // project's notes and timeline rather than only in this inbox view.
  const remarkText = [
    email.subject ? `Subject: ${email.subject}` : undefined,
    email.text,
    filed.length ? `Attachments: ${filed.map((f) => f.name).join(', ')}` : undefined
  ]
    .filter(Boolean)
    .join('\n\n')

  let remarkId: string | undefined
  if (remarkText) {
    const remark: RemarkRecord = {
      siteId: site.siteId,
      remarkId: randomUUID(),
      text: remarkText.slice(0, 4000),
      authorId: EMAIL_UPLOADER,
      authorName: email.fromName ? `${email.fromName} (email)` : `${from} (email)`,
      authorRole: 'viewer',
      createdAt: receivedAt
    }
    await putItem(T.remarks, remark)
    remarkId = remark.remarkId
  }

  const record: InboundEmailRecord = {
    siteId: site.siteId,
    emailId,
    orgId,
    from,
    fromName: email.fromName,
    to: alias,
    subject: email.subject,
    text: email.text,
    messageId: email.messageId,
    attachments: filed,
    remarkId,
    status: 'filed',
    receivedAt,
    filedAt: nowIso()
  }
  await putItem(T.inboundEmails, record)
  await updateFields(T.sites, { siteId: site.siteId }, { updatedAt: receivedAt })

  res.json({ ok: true, siteId: site.siteId, emailId, filed: filed.length, skipped })
})

/* -------------------------- project-facing routes -------------------------- */

/** The project's alias and the messages that have arrived on it, newest first. */
inboundRouter.get('/sites/:siteId', asyncHandler(async (req, res) => {
  const site = await requireSiteAccess(req.user!, req.params.siteId)
  const alias = await ensureInboundAlias(site)
  const rows = await queryAll<InboundEmailRecord>(T.inboundEmails, {
    KeyConditionExpression: 'siteId = :s',
    ExpressionAttributeValues: { ':s': site.siteId }
  })
  rows.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
  res.json({ siteId: site.siteId, siteName: site.name, alias, domain: env.INBOUND_EMAIL_DOMAIN, messages: rows })
}))

/**
 * Issue a new alias for the project. The old address stops resolving, which is
 * how a project recovers from its alias getting onto a spam list.
 */
inboundRouter.post('/sites/:siteId/alias', asyncHandler(async (req, res) => {
  const user = req.user!
  if (!canWrite(user)) throw new HttpError(403, 'You do not have permission to change this project')
  const site = await requireSiteAccess(user, req.params.siteId)
  const alias = newInboundAlias()
  await updateFields(T.sites, { siteId: site.siteId }, { inboundAlias: alias })
  res.json({ siteId: site.siteId, alias })
}))
