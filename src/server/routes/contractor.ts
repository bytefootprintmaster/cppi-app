import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { T, deleteItem, getItem, putItem, queryAll } from '../db'
import { HttpError, asyncHandler, oneOf, optStr, str } from '../lib/http'
import { requireAuth } from '../auth'
import { assertFeature, hasFeature, requireFeature } from '../entitlements'
import { canWrite, isAdmin, orgIdOf, requireSiteAccess } from '../services'
import { queryByOrg } from '../orgs'
import { buildObjectKey, presignDownload, presignUpload } from '../s3'
import { CONTRACTOR_ROLE } from '../roles'
import { DEFAULT_ORG_ID, TRADE_KEYS } from '../types'
import type {
  InvoiceLine,
  InvoiceRecord,
  ScopeItem,
  ScopeRecord,
  SessionUser,
  TradeKey,
  UserRecord
} from '../types'

/**
 * The contractor portal: a project's scopes of work and the white-label invoices
 * raised against them.
 *
 * Both are project data (keyed by `siteId`) and are held to the same tenancy as
 * everything else — a route resolves the project through `requireSiteAccess`
 * first, so a scope can never be read across workspaces. A contractor account is
 * further scoped by the trade on its user record: it sees only its own trade's
 * scopes and the invoices it raised, never the other trades' line items.
 *
 * An invoice's subtotal, HST and total are derived from its lines and rate on
 * every read, never stored, so the arithmetic can't drift from the line items.
 */
export const contractorRouter = Router()

contractorRouter.use(requireAuth)

const SCOPE_STATUS = ['draft', 'issued', 'accepted', 'in_progress', 'completed'] as const
const INVOICE_STATUS = ['draft', 'sent', 'paid', 'void'] as const
const MAX_LINES = 200

const nowIso = () => new Date().toISOString()
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** Money: two decimals, never negative. */
function money(value: unknown, field: string): number {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) throw new HttpError(400, `"${field}" must be a number of 0 or more`)
  return round2(n)
}

/** A quantity: a positive number, so a line can never read as a credit. */
function quantity(value: unknown, field: string): number {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) throw new HttpError(400, `"${field}" must be a number greater than 0`)
  return round2(n)
}

function readTrade(value: unknown): TradeKey {
  return oneOf(value, TRADE_KEYS, 'trade')
}

/** The Ontario HST rate as a fraction (0.13). Rejects anything that isn't one. */
function readRate(value: unknown): number {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0 || n > 1) {
    throw new HttpError(400, '"hstRate" must be a fraction between 0 and 1 (0.13 for Ontario HST)')
  }
  return Math.round(n * 1000) / 1000
}

/** The priced lines on a scope. A draft may have none yet. */
function readScopeItems(value: unknown): ScopeItem[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new HttpError(400, '"items" must be a list')
  if (value.length > MAX_LINES) throw new HttpError(400, `A scope can have at most ${MAX_LINES} line items`)
  return value.map((raw) => {
    const row = (raw ?? {}) as Record<string, unknown>
    return {
      itemId: typeof row.itemId === 'string' && row.itemId ? row.itemId : randomUUID(),
      description: str(row.description, 'item.description', 500),
      quantity: quantity(row.quantity, 'item.quantity'),
      unit: optStr(row.unit, 40) ?? '',
      unitPrice: money(row.unitPrice, 'item.unitPrice')
    }
  })
}

/** The billed lines on an invoice. */
function readInvoiceLines(value: unknown): InvoiceLine[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new HttpError(400, '"lines" must be a list')
  if (value.length > MAX_LINES) throw new HttpError(400, `An invoice can have at most ${MAX_LINES} lines`)
  return value.map((raw) => {
    const row = (raw ?? {}) as Record<string, unknown>
    return {
      lineId: typeof row.lineId === 'string' && row.lineId ? row.lineId : randomUUID(),
      description: str(row.description, 'line.description', 500),
      quantity: quantity(row.quantity, 'line.quantity'),
      unitPrice: money(row.unitPrice, 'line.unitPrice')
    }
  })
}

/** The sum of a scope's priced lines. */
export function scopeSubtotal(items: ScopeItem[]): number {
  return round2(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0))
}

export interface InvoiceTotals {
  subtotal: number
  hst: number
  total: number
}

/** An invoice's money, always derived from its lines so it can never drift. */
export function invoiceTotals(lines: InvoiceLine[], hstRate: number): InvoiceTotals {
  const subtotal = round2(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0))
  const hst = round2(subtotal * hstRate)
  return { subtotal, hst, total: round2(subtotal + hst) }
}

/* ------------------------------- visibility ------------------------------- */

/**
 * The scopes an account may see. A contractor is confined to its own trade; the
 * project team — and anyone without a trade — sees them all.
 */
function visibleScopes(user: SessionUser, scopes: ScopeRecord[]): ScopeRecord[] {
  if (isAdmin(user) || !user.trade) return scopes
  return scopes.filter((scope) => scope.trade === user.trade)
}

/** The invoices an account may see: a contractor only ever sees its own. */
function visibleInvoices(user: SessionUser, invoices: InvoiceRecord[]): InvoiceRecord[] {
  if (isAdmin(user) || !user.trade) return invoices
  return invoices.filter(
    (invoice) => invoice.createdBy === user.userId || invoice.assignedUserId === user.userId
  )
}

/* -------------------------------- reads ---------------------------------- */

function listScopes(siteId: string): Promise<ScopeRecord[]> {
  return queryAll<ScopeRecord>(T.scopes, {
    KeyConditionExpression: 'siteId = :s',
    ExpressionAttributeValues: { ':s': siteId }
  })
}

function listInvoices(siteId: string): Promise<InvoiceRecord[]> {
  return queryAll<InvoiceRecord>(T.invoices, {
    KeyConditionExpression: 'siteId = :s',
    ExpressionAttributeValues: { ':s': siteId }
  })
}

async function loadScope(siteId: string, scopeId: string): Promise<ScopeRecord> {
  const scope = await getItem<ScopeRecord>(T.scopes, { siteId, scopeId })
  if (!scope) throw new HttpError(404, 'That scope of work no longer exists')
  return scope
}

async function loadInvoice(siteId: string, invoiceId: string): Promise<InvoiceRecord> {
  const invoice = await getItem<InvoiceRecord>(T.invoices, { siteId, invoiceId })
  if (!invoice) throw new HttpError(404, 'That invoice no longer exists')
  return invoice
}

/** A scope as the client sees it: the stored row plus its derived subtotal. */
function scopeView(scope: ScopeRecord) {
  return { ...scope, subtotal: scopeSubtotal(scope.items) }
}

/** An invoice as the client sees it: its totals, and a link to its logo. */
async function invoiceView(invoice: InvoiceRecord) {
  return {
    ...invoice,
    totals: invoiceTotals(invoice.lines, invoice.hstRate),
    logoUrl: invoice.logoKey ? await presignDownload(invoice.logoKey, 900) : undefined
  }
}

/**
 * Resolve an assignee for a scope. The name is looked up on the server rather
 * than trusted from the client, and the account must belong to this workspace.
 * An empty id clears the assignment.
 */
async function resolveAssignee(
  orgId: string,
  assignedUserId: unknown
): Promise<{ assignedUserId?: string; assignedName?: string }> {
  const id = optStr(assignedUserId, 100)
  if (!id) return {}
  const target = await getItem<UserRecord>(T.users, { userId: id })
  if (!target || (target.orgId ?? DEFAULT_ORG_ID) !== orgId) {
    throw new HttpError(400, 'That contractor is not in this workspace')
  }
  return { assignedUserId: target.userId, assignedName: target.name }
}

/* -------------------------------- routes --------------------------------- */

/**
 * Everything the Contractor tab needs in one call: the project's scopes and
 * invoices (already filtered for a contractor account), the contractor accounts
 * a scope can be assigned to, and which portal features the workspace's phase
 * includes.
 */
contractorRouter.get('/sites/:siteId', asyncHandler(async (req, res) => {
  const user = req.user!
  const site = await requireSiteAccess(user, req.params.siteId)
  const orgId = orgIdOf(user)

  const [allScopes, allInvoices, users] = await Promise.all([
    listScopes(site.siteId),
    listInvoices(site.siteId),
    queryByOrg<UserRecord>(T.users, orgId)
  ])

  const scopes = visibleScopes(user, allScopes)
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const invoices = visibleInvoices(user, allInvoices)
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  const assignees = users
    .filter((row) => row.trade || row.role === CONTRACTOR_ROLE)
    .map((row) => ({ userId: row.userId, name: row.name, trade: row.trade }))
    .sort((a, b) => a.name.localeCompare(b.name))

  res.json({
    siteId: site.siteId,
    siteName: site.name,
    features: {
      sow: hasFeature(user, 'sowBuilder'),
      invoicing: hasFeature(user, 'invoicing')
    },
    scopes: scopes.map(scopeView),
    invoices: await Promise.all(invoices.map(invoiceView)),
    assignees
  })
}))

/* -------------------------------- scopes --------------------------------- */

contractorRouter.post(
  '/sites/:siteId/scopes',
  requireFeature('sowBuilder'),
  asyncHandler(async (req, res) => {
    const user = req.user!
    if (!canWrite(user)) throw new HttpError(403, 'You do not have permission to add work to this project')
    const site = await requireSiteAccess(user, req.params.siteId)
    const body = (req.body ?? {}) as Record<string, unknown>
    const orgId = orgIdOf(user)
    const at = nowIso()

    const assignee = await resolveAssignee(orgId, body.assignedUserId)
    const scope: ScopeRecord = {
      siteId: site.siteId,
      scopeId: randomUUID(),
      orgId: site.orgId ?? orgId,
      trade: readTrade(body.trade),
      title: str(body.title, 'title', 200),
      description: optStr(body.description, 4000),
      items: readScopeItems(body.items),
      assignedUserId: assignee.assignedUserId,
      assignedName: assignee.assignedName,
      status: 'draft',
      createdBy: user.userId,
      createdAt: at,
      updatedAt: at
    }
    await putItem(T.scopes, scope)
    res.status(201).json({ scope: scopeView(scope) })
  })
)

/**
 * Update a scope. The project team may change anything; a contractor the scope
 * is assigned to may only move its status, which is how they accept it.
 */
contractorRouter.patch('/sites/:siteId/scopes/:scopeId', asyncHandler(async (req, res) => {
  const user = req.user!
  const site = await requireSiteAccess(user, req.params.siteId)
  assertFeature(user, 'sowBuilder')
  const scope = await loadScope(site.siteId, req.params.scopeId)
  const body = (req.body ?? {}) as Record<string, unknown>

  const canEdit = canWrite(user)
  const isAssignee = Boolean(scope.assignedUserId) && scope.assignedUserId === user.userId
  if (!canEdit && !isAssignee) throw new HttpError(403, 'You do not have access to this scope of work')
  if (!canEdit && Object.keys(body).some((key) => key !== 'status')) {
    throw new HttpError(403, 'Only the project team can edit a scope of work')
  }

  const at = nowIso()
  const next: ScopeRecord = {
    ...scope,
    trade: body.trade !== undefined ? readTrade(body.trade) : scope.trade,
    title: body.title !== undefined ? str(body.title, 'title', 200) : scope.title,
    description: body.description !== undefined ? optStr(body.description, 4000) ?? '' : scope.description,
    items: body.items !== undefined ? readScopeItems(body.items) : scope.items,
    status: body.status !== undefined ? oneOf(body.status, SCOPE_STATUS, 'status') : scope.status,
    updatedAt: at
  }
  if (body.assignedUserId !== undefined) {
    const assignee = await resolveAssignee(orgIdOf(user), body.assignedUserId)
    next.assignedUserId = assignee.assignedUserId
    next.assignedName = assignee.assignedName
  }
  if (next.status === 'issued' && !scope.issuedAt) next.issuedAt = at

  await putItem(T.scopes, next)
  res.json({ scope: scopeView(next) })
}))

contractorRouter.delete('/sites/:siteId/scopes/:scopeId', asyncHandler(async (req, res) => {
  const user = req.user!
  if (!canWrite(user)) throw new HttpError(403, 'You do not have permission to remove work from this project')
  const site = await requireSiteAccess(user, req.params.siteId)
  await loadScope(site.siteId, req.params.scopeId)
  await deleteItem(T.scopes, { siteId: site.siteId, scopeId: req.params.scopeId })
  res.json({ ok: true })
}))

/* ------------------------------- invoices -------------------------------- */

/** Presign a logo upload. The key is scoped to the project's own folder. */
contractorRouter.post('/sites/:siteId/invoices/logo', asyncHandler(async (req, res) => {
  const user = req.user!
  if (!canWrite(user)) throw new HttpError(403, 'You do not have permission to upload to this project')
  const site = await requireSiteAccess(user, req.params.siteId)
  const body = (req.body ?? {}) as Record<string, unknown>
  const contentType = optStr(body.contentType, 120) ?? 'image/png'
  if (!contentType.startsWith('image/')) throw new HttpError(400, 'A contractor logo must be an image')
  const name = optStr(body.name, 200) ?? 'logo'
  const key = buildObjectKey(site.siteId, 'image', name)
  const url = await presignUpload(key, contentType, 300)
  res.json({ key, url })
}))

contractorRouter.post(
  '/sites/:siteId/invoices',
  requireFeature('invoicing'),
  asyncHandler(async (req, res) => {
    const user = req.user!
    if (!canWrite(user)) throw new HttpError(403, 'You do not have permission to add an invoice to this project')
    const site = await requireSiteAccess(user, req.params.siteId)
    const body = (req.body ?? {}) as Record<string, unknown>
    const at = nowIso()

    const invoice: InvoiceRecord = {
      siteId: site.siteId,
      invoiceId: randomUUID(),
      orgId: site.orgId ?? orgIdOf(user),
      number: optStr(body.number, 60) ?? `INV-${at.slice(0, 10).replace(/-/g, '')}`,
      contractorName: optStr(body.contractorName, 200) ?? user.name,
      contractorAddress: optStr(body.contractorAddress, 400),
      contractorEmail: optStr(body.contractorEmail, 320),
      contractorPhone: optStr(body.contractorPhone, 60),
      hstNumber: optStr(body.hstNumber, 60),
      logoKey: optStr(body.logoKey, 400),
      lines: readInvoiceLines(body.lines),
      hstRate: body.hstRate !== undefined ? readRate(body.hstRate) : 0.13,
      notes: optStr(body.notes, 2000),
      status: body.status !== undefined ? oneOf(body.status, INVOICE_STATUS, 'status') : 'draft',
      scopeId: optStr(body.scopeId, 100),
      assignedUserId: optStr(body.assignedUserId, 100),
      createdBy: user.userId,
      createdAt: at,
      updatedAt: at
    }
    await putItem(T.invoices, invoice)
    res.status(201).json({ invoice: await invoiceView(invoice) })
  })
)

contractorRouter.patch('/sites/:siteId/invoices/:invoiceId', asyncHandler(async (req, res) => {
  const user = req.user!
  if (!canWrite(user)) throw new HttpError(403, 'You do not have permission to edit an invoice')
  const site = await requireSiteAccess(user, req.params.siteId)
  assertFeature(user, 'invoicing')
  const invoice = await loadInvoice(site.siteId, req.params.invoiceId)
  const body = (req.body ?? {}) as Record<string, unknown>

  const next: InvoiceRecord = {
    ...invoice,
    number: body.number !== undefined ? str(body.number, 'number', 60) : invoice.number,
    contractorName:
      body.contractorName !== undefined ? str(body.contractorName, 'contractorName', 200) : invoice.contractorName,
    contractorAddress:
      body.contractorAddress !== undefined ? optStr(body.contractorAddress, 400) ?? '' : invoice.contractorAddress,
    contractorEmail:
      body.contractorEmail !== undefined ? optStr(body.contractorEmail, 320) ?? '' : invoice.contractorEmail,
    contractorPhone:
      body.contractorPhone !== undefined ? optStr(body.contractorPhone, 60) ?? '' : invoice.contractorPhone,
    hstNumber: body.hstNumber !== undefined ? optStr(body.hstNumber, 60) ?? '' : invoice.hstNumber,
    logoKey: body.logoKey !== undefined ? optStr(body.logoKey, 400) ?? '' : invoice.logoKey,
    lines: body.lines !== undefined ? readInvoiceLines(body.lines) : invoice.lines,
    hstRate: body.hstRate !== undefined ? readRate(body.hstRate) : invoice.hstRate,
    notes: body.notes !== undefined ? optStr(body.notes, 2000) ?? '' : invoice.notes,
    status: body.status !== undefined ? oneOf(body.status, INVOICE_STATUS, 'status') : invoice.status,
    scopeId: body.scopeId !== undefined ? optStr(body.scopeId, 100) ?? '' : invoice.scopeId,
    assignedUserId:
      body.assignedUserId !== undefined ? optStr(body.assignedUserId, 100) ?? '' : invoice.assignedUserId,
    updatedAt: nowIso()
  }
  await putItem(T.invoices, next)
  res.json({ invoice: await invoiceView(next) })
}))

contractorRouter.delete('/sites/:siteId/invoices/:invoiceId', asyncHandler(async (req, res) => {
  const user = req.user!
  if (!canWrite(user)) throw new HttpError(403, 'You do not have permission to delete an invoice')
  const site = await requireSiteAccess(user, req.params.siteId)
  await loadInvoice(site.siteId, req.params.invoiceId)
  await deleteItem(T.invoices, { siteId: site.siteId, invoiceId: req.params.invoiceId })
  res.json({ ok: true })
}))
