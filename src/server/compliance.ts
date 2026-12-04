import { randomUUID } from 'node:crypto'
import type { Request } from 'express'
import { T, deleteItem, getItem, putItem, queryAll, scanAll, updateFields } from './db'
import { orgIdOf } from './services'
import { queryByOrg } from './orgs'
import { deletePrefix } from './s3'
import { PLATFORM_SCOPE } from './types'
import type {
  AuditLogRecord,
  IncidentRecord,
  OrgRecord,
  UserRecord
} from './types'

/**
 * Compliance plumbing: the audit trail, the privacy incident register, and the
 * cascading erasure of a project or a whole workspace. These are the pieces a
 * privacy programme (PIPEDA / Law 25 / GDPR) needs a product to actually have,
 * rather than promise in a policy.
 */

/* --------------------------------- audit --------------------------------- */

export interface AuditMeta {
  /**
   * Where the row belongs. Defaults to the actor's workspace; pass
   * {@link PLATFORM_SCOPE} for a platform-level action.
   */
  scope?: string
  /** Workspace the action touched, when it differs from the actor's at the time. */
  orgId?: string
  targetType?: string
  targetId?: string
  /** Short, non-secret context (names, ids — never tokens or passwords). */
  detail?: string
  /**
   * Actor overrides for flows where the session is not on `req` — chiefly the
   * Google OAuth callback, which Google calls directly with no bearer token.
   */
  actorId?: string
  actorEmail?: string
  actorRole?: string
}

/**
 * Append one row to the audit trail. Best-effort: an audit failure is logged but
 * never breaks the action it describes, so a bookkeeping problem can't take the
 * product down. Call it *after* the action has succeeded.
 */
export async function recordAudit(
  req: Request,
  action: string,
  meta: AuditMeta = {}
): Promise<void> {
  try {
    const at = new Date().toISOString()
    const orgId = meta.orgId ?? req.user?.orgId
    const record: AuditLogRecord = {
      scope: meta.scope ?? orgId ?? PLATFORM_SCOPE,
      logId: `${at}#${randomUUID()}`,
      at,
      action,
      actorId: meta.actorId ?? req.user?.userId,
      actorEmail: meta.actorEmail ?? req.user?.email,
      actorRole: meta.actorRole ?? req.user?.role,
      orgId,
      targetType: meta.targetType,
      targetId: meta.targetId,
      detail: meta.detail,
      ip: req.ip,
      userAgent: req.get('user-agent') ?? undefined
    }
    await putItem(T.auditLog, record)
  } catch (err) {
    console.warn('[cppi] audit write failed:', err)
  }
}

/** The most recent audit rows for a scope, newest first. */
export function listAudit(scope: string, limit = 100): Promise<AuditLogRecord[]> {
  const capped = Math.min(Math.max(limit, 1), 500)
  return queryAll<AuditLogRecord>(T.auditLog, {
    KeyConditionExpression: 'scope = :s',
    ExpressionAttributeValues: { ':s': scope },
    ScanIndexForward: false,
    Limit: capped
  })
}

/* ------------------------------- incidents ------------------------------- */

export interface IncidentInput {
  title: string
  description: string
  discoveredAt?: string
  severity: IncidentRecord['severity']
  personalDataInvolved: boolean
  riskOfSignificantHarm: boolean
  affectedCount?: number
  containment?: string
}

/** Open a new entry in the breach register. */
export async function createIncident(
  scope: string,
  req: Request,
  input: IncidentInput
): Promise<IncidentRecord> {
  const now = new Date().toISOString()
  const record: IncidentRecord = {
    scope,
    incidentId: `inc_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
    title: input.title,
    description: input.description,
    discoveredAt: input.discoveredAt ?? now,
    severity: input.severity,
    personalDataInvolved: input.personalDataInvolved,
    riskOfSignificantHarm: input.riskOfSignificantHarm,
    affectedCount: input.affectedCount,
    containment: input.containment,
    status: 'open',
    createdBy: req.user?.userId ?? 'system',
    createdAt: now,
    updatedAt: now
  }
  await putItem(T.incidents, record)
  return record
}

export function listIncidents(scope: string): Promise<IncidentRecord[]> {
  return queryAll<IncidentRecord>(T.incidents, {
    KeyConditionExpression: 'scope = :s',
    ExpressionAttributeValues: { ':s': scope },
    ScanIndexForward: false
  })
}

export function getIncident(scope: string, incidentId: string): Promise<IncidentRecord | undefined> {
  return getItem<IncidentRecord>(T.incidents, { scope, incidentId })
}

/**
 * Update an incident as it is investigated — most importantly stamping when the
 * regulator and the affected people were told, which is the evidence a breach
 * report leans on.
 */
export async function updateIncident(
  scope: string,
  incidentId: string,
  patch: Partial<IncidentRecord>
): Promise<void> {
  await updateFields(T.incidents, { scope, incidentId }, { ...patch, updatedAt: new Date().toISOString() })
}

/* -------------------------------- erasure -------------------------------- */

/** Child tables partitioned by `siteId`, with the sort key to delete each row by. */
const SITE_CHILD_TABLES: Array<[string, string]> = [
  [T.stages, 'stageId'],
  [T.milestones, 'milestoneId'],
  [T.folders, 'folderId'],
  [T.assets, 'assetId'],
  [T.remarks, 'remarkId'],
  [T.inboundEmails, 'emailId'],
  [T.budget, 'lineId'],
  [T.budgetCategories, 'categoryId'],
  [T.documentIntelligence, 'assetId'],
  [T.findings, 'findingId'],
  [T.relationships, 'relId'],
  [T.scopes, 'scopeId'],
  [T.invoices, 'invoiceId'],
  [T.fileIndex, 'docId']
]

async function deleteRowsBySite(table: string, siteId: string, sortKey: string): Promise<void> {
  const rows = await queryAll<Record<string, unknown>>(table, {
    KeyConditionExpression: 'siteId = :s',
    ExpressionAttributeValues: { ':s': siteId }
  })
  await Promise.all(rows.map((row) => deleteItem(table, { siteId, [sortKey]: row[sortKey] })))
}

/**
 * Erase one project completely: its stored files, every row that hangs off it,
 * and the project itself. The agent's per-file search index is derived data, so
 * it is swept too — file_index directly, and the inverted index (term-keyed, so
 * not queryable by project) by filtering on the project prefix.
 */
export async function eraseSiteData(siteId: string): Promise<void> {
  // Objects first: the bytes are the most sensitive part and the easiest to
  // orphan if a row is removed first.
  await deletePrefix(`sites/${siteId}/`).catch((err) => console.warn('[cppi] S3 erase failed:', err))

  for (const [table, sortKey] of SITE_CHILD_TABLES) {
    await deleteRowsBySite(table, siteId, sortKey)
  }

  await deleteItem(T.projectFacts, { siteId }).catch(() => undefined)

  // file_terms is keyed by term, so the only way to reach a project's postings
  // is to scan and filter. Erasure is rare, so correctness beats speed here.
  try {
    const terms = await scanAll<{ term: string; ref: string }>(T.fileTerms)
    await Promise.all(
      terms
        .filter((row) => (row.ref ?? '').startsWith(`${siteId}#`))
        .map((row) => deleteItem(T.fileTerms, { term: row.term, ref: row.ref }))
    )
  } catch (err) {
    console.warn('[cppi] file-term sweep skipped:', err)
  }
}

/** Delete a user's own rows across the tables keyed by them. */
export async function eraseUser(user: UserRecord): Promise<void> {
  // Field sessions.
  const sessions = await queryAll<{ sessionId: string }>(T.siteSessions, {
    KeyConditionExpression: 'userId = :u',
    ExpressionAttributeValues: { ':u': user.userId }
  })
  await Promise.all(sessions.map((s) => deleteItem(T.siteSessions, { userId: user.userId, sessionId: s.sessionId })))

  // Assistant threads and their messages.
  const threads = await queryAll<{ threadId: string }>(T.chatThreads, {
    IndexName: 'user-index',
    KeyConditionExpression: 'userId = :u',
    ExpressionAttributeValues: { ':u': user.userId }
  })
  for (const thread of threads) {
    const messages = await queryAll<{ messageId: string }>(T.chatMessages, {
      KeyConditionExpression: 'threadId = :t',
      ExpressionAttributeValues: { ':t': thread.threadId }
    })
    await Promise.all(
      messages.map((m) => deleteItem(T.chatMessages, { threadId: thread.threadId, messageId: m.messageId }))
    )
    await deleteItem(T.chatThreads, { threadId: thread.threadId })
  }

  await deleteItem(T.kpis, { userId: user.userId }).catch(() => undefined)
  await deleteItem(T.googleConnections, { userId: user.userId }).catch(() => undefined)
  await deleteItem(T.credentials, { email: user.email }).catch(() => undefined)
  await deleteItem(T.users, { userId: user.userId })
}

/**
 * Erase a whole workspace: every project and its files, every account and its
 * personal rows, its invitations, and the workspace row itself. This is the
 * "delete my account and everything in it" action a customer is entitled to,
 * and it is deliberately destructive and hard to trigger by accident (the route
 * requires the exact workspace name to be typed back).
 */
export async function eraseWorkspaceData(org: OrgRecord): Promise<{ sites: number; users: number }> {
  const sites = await queryByOrg<{ siteId: string }>(T.sites, org.orgId)
  for (const site of sites) await eraseSiteData(site.siteId)

  const users = await queryByOrg<UserRecord>(T.users, org.orgId)
  for (const user of users) await eraseUser(user)

  const invites = await queryByOrg<{ token: string }>(T.invites, org.orgId)
  await Promise.all(invites.map((i) => deleteItem(T.invites, { token: i.token })))

  await deleteItem(T.orgs, { orgId: org.orgId })
  return { sites: sites.length, users: users.length }
}

/** The scope an audit/incident row belongs to for a normal, non-platform caller. */
export function scopeOf(req: Request): string {
  return req.user ? orgIdOf(req.user) : PLATFORM_SCOPE
}
