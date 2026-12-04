import { Router } from 'express'
import type { Response } from 'express'
import { T, getItem, queryAll, updateFields } from '../db'
import { HttpError, asyncHandler, oneOf, optStr, str } from '../lib/http'
import { requireAdmin, requireAuth } from '../auth'
import { accessibleSites, orgIdOf } from '../services'
import { ADMIN_ROLE, SUPER_ADMIN_ROLE, isSuperAdmin } from '../roles'
import { getOrg, queryByOrg } from '../orgs'
import { getConnection } from '../integrations/store'
import {
  createIncident,
  eraseUser,
  eraseWorkspaceData,
  getIncident,
  listAudit,
  listIncidents,
  recordAudit,
  updateIncident
} from '../compliance'
import { PLATFORM_SCOPE } from '../types'
import type {
  AssetRecord,
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
  ProjectFactsRecord,
  RemarkRecord,
  SiteRecord,
  UserRecord
} from '../types'

/**
 * Privacy & compliance. Everything a customer's data-protection rights need to
 * be real in the product:
 *
 *  - access  — export a person's data, or a whole workspace's (`GET /export…`);
 *  - erasure — delete an account (`DELETE /account`) or a workspace (`DELETE /workspace`);
 *  - a record of processing — the audit trail (`GET /audit`);
 *  - a breach register — the incident log (`/incidents`), with the fields that
 *    decide whether the OPC and the affected people must be told.
 *
 * The workspace is always taken from the session, never the request, so one
 * customer can never export or erase another's data.
 */
export const privacyRouter = Router()

/* ------------------------------ DSR: access ------------------------------ */

/** The tables that hang off one project, with a friendly label for the export. */
const SITE_TABLES: Array<{ table: string; label: string }> = [
  { table: T.stages, label: 'stages' },
  { table: T.milestones, label: 'milestones' },
  { table: T.folders, label: 'folders' },
  { table: T.assets, label: 'assets' },
  { table: T.remarks, label: 'remarks' },
  { table: T.inboundEmails, label: 'inboundEmails' },
  { table: T.budget, label: 'budget' },
  { table: T.budgetCategories, label: 'budgetCategories' },
  { table: T.documentIntelligence, label: 'documentIntelligence' },
  { table: T.findings, label: 'findings' },
  { table: T.relationships, label: 'relationships' },
  { table: T.scopes, label: 'scopes' },
  { table: T.invoices, label: 'invoices' }
]

function rowsBySite<Item>(table: string, siteId: string): Promise<Item[]> {
  return queryAll<Item>(table, {
    KeyConditionExpression: 'siteId = :s',
    ExpressionAttributeValues: { ':s': siteId }
  })
}

/** Everything a single project holds, for the workspace export. */
async function collectSite(site: SiteRecord): Promise<Record<string, unknown>> {
  const project: Record<string, unknown> = { site, projectFacts: null }
  project.projectFacts = (await getItem<ProjectFactsRecord>(T.projectFacts, { siteId: site.siteId })) ?? null
  for (const { table, label } of SITE_TABLES) {
    project[label] = await rowsBySite<Record<string, unknown>>(table, site.siteId)
  }
  return project
}

function sendJson(res: Response, filename: string, payload: unknown): void {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.send(JSON.stringify(payload, null, 2))
}

/**
 * A person's own data. This is the "right of access" answer: their profile,
 * their workspace, the projects they can see, and every row that names them —
 * their uploads, remarks, field sessions and assistant conversations — with the
 * Google connection described but its token never included.
 */
privacyRouter.get('/export', requireAuth, asyncHandler(async (req, res) => {
  const me = req.user!
  const user = await getItem<UserRecord>(T.users, { userId: me.userId })
  const [org, connection, sites] = await Promise.all([
    getOrg(orgIdOf(me)),
    getConnection(me.userId),
    accessibleSites(me)
  ])

  const perSite = await Promise.all(
    sites.map(async (site) => {
      const [assets, remarks] = await Promise.all([
        rowsBySite<AssetRecord>(T.assets, site.siteId),
        rowsBySite<RemarkRecord>(T.remarks, site.siteId)
      ])
      return {
        site,
        uploadedByMe: assets.filter((a) => a.uploadedBy === me.userId),
        remarksByMe: remarks.filter((r) => r.authorId === me.userId)
      }
    })
  )

  const [sessions, threads, audit] = await Promise.all([
    queryAll<Record<string, unknown>>(T.siteSessions, {
      KeyConditionExpression: 'userId = :u',
      ExpressionAttributeValues: { ':u': me.userId }
    }),
    queryAll<{ threadId: string }>(T.chatThreads, {
      IndexName: 'user-index',
      KeyConditionExpression: 'userId = :u',
      ExpressionAttributeValues: { ':u': me.userId }
    }),
    listAudit(orgIdOf(me), 500)
  ])

  const conversations = await Promise.all(
    threads.map(async (thread) => ({
      thread,
      messages: await queryAll<Record<string, unknown>>(T.chatMessages, {
        KeyConditionExpression: 'threadId = :t',
        ExpressionAttributeValues: { ':t': thread.threadId }
      })
    }))
  )

  await recordAudit(req, 'privacy.export.self', { targetType: 'user', targetId: me.userId })

  sendJson(res, 'cppi-my-data.json', {
    exportedAt: new Date().toISOString(),
    subject: user ?? { userId: me.userId, email: me.email },
    workspace: org ?? null,
    googleConnection: connection
      ? { email: connection.email, scopes: connection.scopes, connectedAt: connection.connectedAt }
      : null,
    projects: perSite,
    fieldSessions: sessions,
    conversations,
    auditTrailOfMyActions: audit.filter((row) => row.actorId === me.userId)
  })
}))

/**
 * A whole workspace's data, for the workspace administrator. The admin is the
 * controller of the projects and people in their tenant, so this is their
 * access request to answer — not a platform super admin's.
 */
privacyRouter.get('/export/workspace', requireAdmin, asyncHandler(async (req, res) => {
  const orgId = orgIdOf(req.user!)
  const [org, users, invites, sites] = await Promise.all([
    getOrg(orgId),
    queryByOrg<UserRecord>(T.users, orgId),
    queryByOrg<Record<string, unknown>>(T.invites, orgId),
    queryByOrg<SiteRecord>(T.sites, orgId)
  ])

  const projects = await Promise.all(sites.map(collectSite))

  // Google connections are described, never shipped with their tokens.
  const connections = (
    await Promise.all(
      users.map(async (u) => {
        const c = await getConnection(u.userId)
        return c ? { userId: u.userId, email: c.email, scopes: c.scopes, connectedAt: c.connectedAt } : null
      })
    )
  ).filter((c): c is NonNullable<typeof c> => c !== null)

  const sessions = await Promise.all(
    users.map((u) =>
      queryAll<Record<string, unknown>>(T.siteSessions, {
        KeyConditionExpression: 'userId = :u',
        ExpressionAttributeValues: { ':u': u.userId }
      })
    )
  )

  await recordAudit(req, 'privacy.export.workspace', { targetType: 'org', targetId: orgId })

  sendJson(res, `cppi-workspace-${org?.slug ?? orgId}.json`, {
    exportedAt: new Date().toISOString(),
    workspace: org ?? null,
    users,
    invites,
    googleConnections: connections,
    projects,
    fieldSessions: sessions.flat()
  })
}))

/* ----------------------------- DSR: erasure ------------------------------ */

/**
 * Delete your own account. Guarded by typing your email back, and refused for a
 * platform super admin (which would lock the platform out). If you are the last
 * member of your workspace, the workspace and its projects go with you; if
 * others remain, ownership passes to another admin.
 */
privacyRouter.delete('/account', requireAuth, asyncHandler(async (req, res) => {
  const me = req.user!
  if (me.role === SUPER_ADMIN_ROLE) {
    throw new HttpError(400, 'A platform super admin account cannot be self-deleted. Ask another super admin.')
  }
  const confirm = str(req.body?.confirm, 'confirm', 320).toLowerCase()
  if (confirm !== me.email.toLowerCase()) {
    throw new HttpError(400, 'Type your email address to confirm account deletion')
  }

  const user = await getItem<UserRecord>(T.users, { userId: me.userId })
  if (!user) throw new HttpError(404, 'Account not found')

  const orgId = orgIdOf(me)
  const org = await getOrg(orgId)
  const members = await queryByOrg<UserRecord>(T.users, orgId)
  const others = members.filter((m) => m.userId !== me.userId)

  await recordAudit(req, 'privacy.account.delete', {
    targetType: 'user',
    targetId: me.userId,
    orgId,
    detail: me.email
  })

  if (others.length === 0 && org) {
    // Nothing left in the workspace, so the workspace goes too.
    const result = await eraseWorkspaceData(org)
    res.json({ ok: true, workspaceDeleted: true, ...result })
    return
  }

  await eraseUser(user)
  if (org && org.ownerUserId === me.userId) {
    const nextOwner = others.find((m) => m.role === ADMIN_ROLE) ?? others[0]
    await updateFields(T.orgs, { orgId }, { ownerUserId: nextOwner.userId, updatedAt: new Date().toISOString() })
  }
  res.json({ ok: true, workspaceDeleted: false })
}))

/**
 * Erase the whole workspace and everything in it. Guarded by typing the
 * workspace name back. This is the customer's "delete everything" action and is
 * deliberately irreversible.
 */
privacyRouter.delete('/workspace', requireAdmin, asyncHandler(async (req, res) => {
  const orgId = orgIdOf(req.user!)
  const org = await getOrg(orgId)
  if (!org) throw new HttpError(404, 'Workspace not found')

  const confirm = str(req.body?.confirm, 'confirm', 200)
  if (confirm !== org.name) {
    throw new HttpError(400, `Type the workspace name ("${org.name}") to confirm deletion`)
  }

  await recordAudit(req, 'privacy.workspace.delete', {
    targetType: 'org',
    targetId: orgId,
    orgId,
    detail: org.name
  })

  const result = await eraseWorkspaceData(org)
  res.json({ ok: true, ...result })
}))

/* ------------------------------- audit trail ------------------------------ */

/** The workspace's audit trail, newest first. */
privacyRouter.get('/audit', requireAdmin, asyncHandler(async (req, res) => {
  const limit = Number(req.query.limit ?? 100)
  const rows = await listAudit(orgIdOf(req.user!), Number.isFinite(limit) ? limit : 100)
  res.json({ audit: rows })
}))

/* ---------------------------- breach register ---------------------------- */

const SEVERITIES: readonly IncidentSeverity[] = ['low', 'medium', 'high']
const STATUSES: readonly IncidentStatus[] = ['open', 'contained', 'closed']

function readBool(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw new HttpError(400, `"${field}" must be true or false`)
  return value
}

/** A super admin may also see and record platform-level rows, via `scope=platform`. */
function incidentScope(req: Parameters<typeof recordAudit>[0], wanted: string | undefined): string {
  if (wanted === PLATFORM_SCOPE) {
    if (!isSuperAdmin(req.user!)) throw new HttpError(403, 'Only a platform super admin can use platform scope')
    return PLATFORM_SCOPE
  }
  return orgIdOf(req.user!)
}

privacyRouter.get('/incidents', requireAdmin, asyncHandler(async (req, res) => {
  const scope = incidentScope(req, optStr(req.query.scope, 40))
  res.json({ incidents: await listIncidents(scope) })
}))

privacyRouter.post('/incidents', requireAdmin, asyncHandler(async (req, res) => {
  const scope = incidentScope(req, readBool(req.body?.platform ?? false, 'platform') ? PLATFORM_SCOPE : undefined)
  const affectedRaw = req.body?.affectedCount
  const affected = affectedRaw === undefined || affectedRaw === null ? undefined : Math.round(Number(affectedRaw))

  const incident = await createIncident(scope, req, {
    title: str(req.body?.title, 'title', 200),
    description: str(req.body?.description, 'description', 4000),
    discoveredAt: optStr(req.body?.discoveredAt, 40),
    severity: oneOf(req.body?.severity, SEVERITIES, 'severity'),
    personalDataInvolved: readBool(req.body?.personalDataInvolved ?? false, 'personalDataInvolved'),
    riskOfSignificantHarm: readBool(req.body?.riskOfSignificantHarm ?? false, 'riskOfSignificantHarm'),
    affectedCount: affected !== undefined && Number.isFinite(affected) ? affected : undefined,
    containment: optStr(req.body?.containment, 4000)
  })

  await recordAudit(req, 'incident.create', {
    scope: incident.scope,
    targetType: 'incident',
    targetId: incident.incidentId,
    detail: incident.title
  })
  res.status(201).json({ incident })
}))

privacyRouter.patch('/incidents/:incidentId', requireAdmin, asyncHandler(async (req, res) => {
  const scope = incidentScope(req, optStr(req.query.scope, 40))
  const incident = await getIncident(scope, req.params.incidentId)
  if (!incident) throw new HttpError(404, 'Incident not found')

  const patch: Partial<IncidentRecord> = {}
  if (req.body?.title !== undefined) patch.title = str(req.body.title, 'title', 200)
  if (req.body?.description !== undefined) patch.description = str(req.body.description, 'description', 4000)
  if (req.body?.severity !== undefined) patch.severity = oneOf(req.body.severity, SEVERITIES, 'severity')
  if (req.body?.status !== undefined) patch.status = oneOf(req.body.status, STATUSES, 'status')
  if (req.body?.containment !== undefined) patch.containment = optStr(req.body.containment, 4000)
  if (req.body?.personalDataInvolved !== undefined) {
    patch.personalDataInvolved = readBool(req.body.personalDataInvolved, 'personalDataInvolved')
  }
  if (req.body?.riskOfSignificantHarm !== undefined) {
    patch.riskOfSignificantHarm = readBool(req.body.riskOfSignificantHarm, 'riskOfSignificantHarm')
  }
  if (req.body?.reportedToRegulatorAt !== undefined) {
    patch.reportedToRegulatorAt = optStr(req.body.reportedToRegulatorAt, 40)
  }
  if (req.body?.individualsNotifiedAt !== undefined) {
    patch.individualsNotifiedAt = optStr(req.body.individualsNotifiedAt, 40)
  }
  if (Object.keys(patch).length === 0) throw new HttpError(400, 'Nothing to update')

  await updateIncident(scope, incident.incidentId, patch)
  await recordAudit(req, 'incident.update', {
    scope,
    targetType: 'incident',
    targetId: incident.incidentId,
    detail: patch.status ?? patch.severity
  })
  res.json({ ok: true })
}))
