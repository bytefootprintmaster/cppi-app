import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { useApi } from '../lib/useApi'
import { formatDate, formatMoney } from '../lib/format'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Empty,
  ErrorNote,
  Field,
  Loading,
  Modal,
  useConfirm,
  useToast,
  type BadgeTone
} from './ui'
import {
  IconCheck,
  IconDownload,
  IconEdit,
  IconPlus,
  IconReceipt,
  IconTrash,
  IconUpload,
  IconX
} from './icons'
import { TRADE_KEYS, TRADE_LABEL } from '../../server/types'
import type { InvoiceStatus, ScopeStatus, TradeKey } from '../../server/types'

/* ------------------------------- api shapes ------------------------------ */

interface ScopeItem {
  itemId: string
  description: string
  quantity: number
  unit: string
  unitPrice: number
}

interface Scope {
  siteId: string
  scopeId: string
  trade: TradeKey
  title: string
  description?: string
  items: ScopeItem[]
  assignedUserId?: string
  assignedName?: string
  status: ScopeStatus
  subtotal: number
  issuedAt?: string
  createdAt: string
  updatedAt: string
}

interface InvoiceLine {
  lineId: string
  description: string
  quantity: number
  unitPrice: number
}

interface Invoice {
  siteId: string
  invoiceId: string
  number: string
  contractorName: string
  contractorAddress?: string
  contractorEmail?: string
  contractorPhone?: string
  hstNumber?: string
  logoKey?: string
  logoUrl?: string
  lines: InvoiceLine[]
  hstRate: number
  notes?: string
  status: InvoiceStatus
  scopeId?: string
  totals: { subtotal: number; hst: number; total: number }
  createdAt: string
  updatedAt: string
}

interface Assignee {
  userId: string
  name: string
  trade?: TradeKey
}

interface ContractorContext {
  siteId: string
  siteName: string
  features: { sow: boolean; invoicing: boolean }
  scopes: Scope[]
  invoices: Invoice[]
  assignees: Assignee[]
}

/* -------------------------------- wording -------------------------------- */

const SCOPE_STATUS_META: Record<ScopeStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Draft', tone: 'gray' },
  issued: { label: 'Issued', tone: 'blue' },
  accepted: { label: 'Accepted', tone: 'green' },
  in_progress: { label: 'In progress', tone: 'amber' },
  completed: { label: 'Completed', tone: 'green' }
}

const INVOICE_STATUS_META: Record<InvoiceStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Draft', tone: 'gray' },
  sent: { label: 'Sent', tone: 'blue' },
  paid: { label: 'Paid', tone: 'green' },
  void: { label: 'Void', tone: 'red' }
}

const SCOPE_STATUSES: ScopeStatus[] = ['draft', 'issued', 'accepted', 'in_progress', 'completed']
const INVOICE_STATUSES: InvoiceStatus[] = ['draft', 'sent', 'paid', 'void']

const newItem = (): ScopeItem => ({ itemId: crypto.randomUUID(), description: '', quantity: 1, unit: '', unitPrice: 0 })
const newLine = (): InvoiceLine => ({ lineId: crypto.randomUUID(), description: '', quantity: 1, unitPrice: 0 })

const lineTotal = (quantity: number, unitPrice: number) => Math.round(quantity * unitPrice * 100) / 100

/* ------------------------------- component ------------------------------- */

/**
 * The Contractor tab: a project's scopes of work and the white-label invoices
 * raised against them. The Scope of Work builder is a Growth feature and the
 * invoicing is a Starter one, so each section appears only when the workspace's
 * phase includes it — the server enforces the same gates.
 */
export function Contractor({ siteId, canWrite, isAdmin }: { siteId: string; canWrite: boolean; isAdmin: boolean }) {
  const ctx = useApi<ContractorContext>(`/contractor/sites/${siteId}`)
  const toast = useToast()
  const confirm = useConfirm()

  const [scopeDraft, setScopeDraft] = useState<ScopeDraft | null>(null)
  const [invoiceDraft, setInvoiceDraft] = useState<InvoiceDraft | null>(null)
  const [error, setError] = useState<string | null>(null)

  const data = ctx.data

  async function removeScope(scope: Scope) {
    const ok = await confirm({
      title: 'Delete scope of work',
      message: `Delete “${scope.title}”? Its priced line items cannot be recovered.`,
      confirmLabel: 'Delete scope'
    })
    if (!ok) return
    setError(null)
    try {
      await api(`/contractor/sites/${siteId}/scopes/${scope.scopeId}`, { method: 'DELETE' })
      await ctx.reload()
      toast.success('Scope of work deleted.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the scope')
    }
  }

  async function removeInvoice(invoice: Invoice) {
    const ok = await confirm({
      title: 'Delete invoice',
      message: `Delete invoice ${invoice.number}? This cannot be undone.`,
      confirmLabel: 'Delete invoice'
    })
    if (!ok) return
    setError(null)
    try {
      await api(`/contractor/sites/${siteId}/invoices/${invoice.invoiceId}`, { method: 'DELETE' })
      await ctx.reload()
      toast.success('Invoice deleted.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the invoice')
    }
  }

  if (ctx.loading && !data) return <Loading label="Loading the contractor portal…" />
  if (ctx.error && !data) return <ErrorNote message={ctx.error} />
  if (!data) return null

  return (
    <div className="stack">
      <ErrorNote message={error} />

      <div className="alert alert-info">
        Contractors are scoped to their own trade: a framer sees only the framing scope and the invoices it
        raised. Issue a scope here, then let the contractor accept it and bill against it.
      </div>

      {/* ------------------------------ scopes ------------------------------ */}
      <Card>
        <CardHeader
          title="Scopes of work"
          sub="The priced list of work one trade is being asked to do."
          action={
            canWrite && data.features.sow ? (
              <Button onClick={() => setScopeDraft({ trade: 'framing', title: '', description: '', assignedUserId: '', items: [newItem()] })}>
                <IconPlus size={16} />
                New scope
              </Button>
            ) : undefined
          }
        />
        <div className="card-body">
          {!data.features.sow ? (
            <Empty title="The Scope of Work builder is part of the Growth plan">
              Upgrade this workspace to Growth or Pro to draft scopes and hand them to contractors.
            </Empty>
          ) : data.scopes.length === 0 ? (
            <Empty title="No scopes of work yet">
              Create a scope, price its lines, and assign it to a trade. The contractor sees only their own.
            </Empty>
          ) : (
            <div className="contract-list">
              {data.scopes.map((scope) => (
                <div className="contract-row" key={scope.scopeId}>
                  <div className="contract-row-main">
                    <div className="contract-row-head">
                      <span className="contract-row-title">{scope.title}</span>
                      <Badge tone="gray">{TRADE_LABEL[scope.trade] ?? scope.trade}</Badge>
                      <Badge tone={SCOPE_STATUS_META[scope.status].tone}>{SCOPE_STATUS_META[scope.status].label}</Badge>
                    </div>
                    <div className="contract-row-meta">
                      <span>
                        {scope.items.length} line{scope.items.length === 1 ? '' : 's'}
                      </span>
                      <span>·</span>
                      <span>{formatMoney(scope.subtotal)}</span>
                      {scope.assignedName ? (
                        <>
                          <span>·</span>
                          <span>Assigned to {scope.assignedName}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="contract-row-actions">
                    {canWrite ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setScopeDraft({
                            scopeId: scope.scopeId,
                            trade: scope.trade,
                            title: scope.title,
                            description: scope.description ?? '',
                            assignedUserId: scope.assignedUserId ?? '',
                            items: scope.items.length ? scope.items : [newItem()],
                            status: scope.status
                          })
                        }
                      >
                        <IconEdit size={15} />
                        Edit
                      </Button>
                    ) : null}
                    {canWrite ? (
                      <Button size="sm" variant="danger" onClick={() => removeScope(scope)} aria-label="Delete scope">
                        <IconTrash size={15} />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* ----------------------------- invoices ----------------------------- */}
      <Card>
        <CardHeader
          title="Invoices"
          sub="White-label invoices, branded with the contractor's logo and HST number."
          action={
            canWrite ? (
              <Button
                onClick={() =>
                  setInvoiceDraft({
                    number: '',
                    contractorName: '',
                    contractorAddress: '',
                    contractorEmail: '',
                    contractorPhone: '',
                    hstNumber: '',
                    logoKey: '',
                    logoUrl: '',
                    lines: [newLine()],
                    hstRatePct: '13',
                    notes: '',
                    status: 'draft'
                  })
                }
              >
                <IconPlus size={16} />
                New invoice
              </Button>
            ) : undefined
          }
        />
        <div className="card-body">
          {data.invoices.length === 0 ? (
            <Empty title="No invoices yet">
              Raise an invoice against a scope, or from scratch, and it appears here with its subtotal, HST and total.
            </Empty>
          ) : (
            <div className="contract-list">
              {data.invoices.map((invoice) => (
                <div className="contract-row" key={invoice.invoiceId}>
                  <div className="contract-row-main">
                    <div className="contract-row-head">
                      <span className="contract-row-title">{invoice.number}</span>
                      <Badge tone={INVOICE_STATUS_META[invoice.status].tone}>
                        {INVOICE_STATUS_META[invoice.status].label}
                      </Badge>
                    </div>
                    <div className="contract-row-meta">
                      <span>{invoice.contractorName}</span>
                      <span>·</span>
                      <span>{formatMoney(invoice.totals.total)}</span>
                      <span>·</span>
                      <span>
                        {formatMoney(invoice.totals.subtotal)} + {formatMoney(invoice.totals.hst)} HST
                      </span>
                      <span>·</span>
                      <span>{formatDate(invoice.createdAt)}</span>
                    </div>
                  </div>
                  <div className="contract-row-actions">
                    {invoice.logoUrl ? (
                      <a className="btn btn-ghost btn-sm" href={invoice.logoUrl} target="_blank" rel="noreferrer noopener">
                        <IconDownload size={15} />
                        Logo
                      </a>
                    ) : null}
                    {canWrite ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setInvoiceDraft({
                            invoiceId: invoice.invoiceId,
                            number: invoice.number,
                            contractorName: invoice.contractorName,
                            contractorAddress: invoice.contractorAddress ?? '',
                            contractorEmail: invoice.contractorEmail ?? '',
                            contractorPhone: invoice.contractorPhone ?? '',
                            hstNumber: invoice.hstNumber ?? '',
                            logoKey: invoice.logoKey ?? '',
                            logoUrl: invoice.logoUrl ?? '',
                            lines: invoice.lines.length ? invoice.lines : [newLine()],
                            hstRatePct: String(Math.round(invoice.hstRate * 1000) / 10),
                            notes: invoice.notes ?? '',
                            status: invoice.status
                          })
                        }
                      >
                        <IconEdit size={15} />
                        Edit
                      </Button>
                    ) : null}
                    {canWrite || isAdmin ? (
                      <Button size="sm" variant="danger" onClick={() => removeInvoice(invoice)} aria-label="Delete invoice">
                        <IconTrash size={15} />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {scopeDraft ? (
        <ScopeModal
          siteId={siteId}
          assignees={data.assignees}
          draft={scopeDraft}
          onClose={() => setScopeDraft(null)}
          onSaved={async () => {
            setScopeDraft(null)
            await ctx.reload()
          }}
        />
      ) : null}

      {invoiceDraft ? (
        <InvoiceModal
          siteId={siteId}
          draft={invoiceDraft}
          onClose={() => setInvoiceDraft(null)}
          onSaved={async () => {
            setInvoiceDraft(null)
            await ctx.reload()
          }}
        />
      ) : null}
    </div>
  )
}

/* ------------------------------ scope editor ----------------------------- */

interface ScopeDraft {
  scopeId?: string
  trade: TradeKey
  title: string
  description: string
  assignedUserId: string
  items: ScopeItem[]
  status?: ScopeStatus
}

function ScopeModal({
  siteId,
  assignees,
  draft,
  onClose,
  onSaved
}: {
  siteId: string
  assignees: Assignee[]
  draft: ScopeDraft
  onClose: () => void
  onSaved: () => void | Promise<void>
}) {
  const toast = useToast()
  const [form, setForm] = useState<ScopeDraft>(draft)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const subtotal = form.items.reduce((sum, item) => sum + lineTotal(item.quantity, item.unitPrice), 0)

  function setItem(index: number, patch: Partial<ScopeItem>) {
    setForm((prev) => ({ ...prev, items: prev.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) }))
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const body = {
        trade: form.trade,
        title: form.title,
        description: form.description,
        assignedUserId: form.assignedUserId,
        items: form.items.filter((item) => item.description.trim() !== ''),
        status: form.status
      }
      if (form.scopeId) {
        await api(`/contractor/sites/${siteId}/scopes/${form.scopeId}`, { method: 'PATCH', body })
      } else {
        await api(`/contractor/sites/${siteId}/scopes`, { method: 'POST', body })
      }
      toast.success(form.scopeId ? 'Scope of work updated.' : 'Scope of work created.')
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the scope of work')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      wide
      title={form.scopeId ? 'Edit scope of work' : 'New scope of work'}
      onClose={onClose}
      footer={
        <div className="mform-foot">
          <span className="small muted">Subtotal {formatMoney(subtotal)}</span>
          <div className="row" style={{ gap: 8 }}>
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button
              onClick={save}
              loading={saving}
              disabled={form.title.trim() === '' || form.items.every((item) => item.description.trim() === '')}
            >
              <IconCheck size={16} />
              Save scope
            </Button>
          </div>
        </div>
      }
    >
      <div className="stack">
        <ErrorNote message={error} />
        <div className="grid grid-2">
          <Field label="Title">
            <input className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </Field>
          <Field label="Trade">
            <select
              className="select"
              value={form.trade}
              onChange={(event) => setForm({ ...form, trade: event.target.value as TradeKey })}
            >
              {TRADE_KEYS.map((trade) => (
                <option key={trade} value={trade}>
                  {TRADE_LABEL[trade]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Assign to" hint="The contractor account this scope is issued to.">
            <select
              className="select"
              value={form.assignedUserId}
              onChange={(event) => setForm({ ...form, assignedUserId: event.target.value })}
            >
              <option value="">Unassigned</option>
              {assignees.map((assignee) => (
                <option key={assignee.userId} value={assignee.userId}>
                  {assignee.name}
                  {assignee.trade ? ` — ${TRADE_LABEL[assignee.trade]}` : ''}
                </option>
              ))}
            </select>
          </Field>
          {form.scopeId ? (
            <Field label="Status">
              <select
                className="select"
                value={form.status ?? 'draft'}
                onChange={(event) => setForm({ ...form, status: event.target.value as ScopeStatus })}
              >
                {SCOPE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {SCOPE_STATUS_META[status].label}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
        </div>
        <Field label="Description">
          <textarea
            className="textarea"
            rows={2}
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
          />
        </Field>

        <div className="contract-lines">
          <div className="contract-lines-head">
            <span>Description</span>
            <span>Qty</span>
            <span>Unit</span>
            <span>Unit price</span>
            <span className="contract-lines-total">Total</span>
            <span />
          </div>
          {form.items.map((item, index) => (
            <div className="contract-line" key={item.itemId}>
              <input
                className="input"
                placeholder="Describe the work"
                value={item.description}
                onChange={(event) => setItem(index, { description: event.target.value })}
              />
              <input
                className="input"
                type="number"
                min="0"
                step="1"
                value={item.quantity}
                onChange={(event) => setItem(index, { quantity: Number(event.target.value) })}
              />
              <input
                className="input"
                placeholder="ea"
                value={item.unit}
                onChange={(event) => setItem(index, { unit: event.target.value })}
              />
              <input
                className="input"
                type="number"
                min="0"
                step="0.01"
                value={item.unitPrice}
                onChange={(event) => setItem(index, { unitPrice: Number(event.target.value) })}
              />
              <span className="contract-line-total">{formatMoney(lineTotal(item.quantity, item.unitPrice))}</span>
              <button
                type="button"
                className="mform-assign-x"
                aria-label="Remove line"
                onClick={() => setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }))}
              >
                <IconX size={14} />
              </button>
            </div>
          ))}
          <Button variant="ghost" size="sm" onClick={() => setForm((prev) => ({ ...prev, items: [...prev.items, newItem()] }))}>
            <IconPlus size={15} />
            Add line
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/* ----------------------------- invoice editor ---------------------------- */

interface InvoiceDraft {
  invoiceId?: string
  number: string
  contractorName: string
  contractorAddress: string
  contractorEmail: string
  contractorPhone: string
  hstNumber: string
  logoKey: string
  logoUrl: string
  lines: InvoiceLine[]
  hstRatePct: string
  notes: string
  status: InvoiceStatus
}

function InvoiceModal({
  siteId,
  draft,
  onClose,
  onSaved
}: {
  siteId: string
  draft: InvoiceDraft
  onClose: () => void
  onSaved: () => void | Promise<void>
}) {
  const toast = useToast()
  const [form, setForm] = useState<InvoiceDraft>(draft)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const rate = Number(form.hstRatePct) / 100
  const subtotal = form.lines.reduce((sum, line) => sum + lineTotal(line.quantity, line.unitPrice), 0)
  const hst = Number.isFinite(rate) ? Math.round(subtotal * rate * 100) / 100 : 0

  function setLine(index: number, patch: Partial<InvoiceLine>) {
    setForm((prev) => ({ ...prev, lines: prev.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)) }))
  }

  async function uploadLogo(file: File) {
    setUploading(true)
    setError(null)
    try {
      const presign = await api<{ key: string; url: string }>(`/contractor/sites/${siteId}/invoices/logo`, {
        method: 'POST',
        body: { name: file.name, contentType: file.type || 'image/png' }
      })
      const res = await fetch(presign.url, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'image/png' },
        body: file
      })
      if (!res.ok) throw new Error('The logo could not be uploaded')
      setForm((prev) => ({ ...prev, logoKey: presign.key, logoUrl: URL.createObjectURL(file) }))
      toast.success('Logo uploaded.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload the logo')
    } finally {
      setUploading(false)
    }
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const body = {
        number: form.number,
        contractorName: form.contractorName,
        contractorAddress: form.contractorAddress,
        contractorEmail: form.contractorEmail,
        contractorPhone: form.contractorPhone,
        hstNumber: form.hstNumber,
        logoKey: form.logoKey,
        lines: form.lines.filter((line) => line.description.trim() !== ''),
        hstRate: Number.isFinite(rate) ? rate : 0.13,
        notes: form.notes,
        status: form.status
      }
      if (form.invoiceId) {
        await api(`/contractor/sites/${siteId}/invoices/${form.invoiceId}`, { method: 'PATCH', body })
      } else {
        await api(`/contractor/sites/${siteId}/invoices`, { method: 'POST', body })
      }
      toast.success(form.invoiceId ? 'Invoice updated.' : 'Invoice created.')
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the invoice')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      wide
      title={form.invoiceId ? 'Edit invoice' : 'New invoice'}
      onClose={onClose}
      footer={
        <div className="mform-foot">
          <span className="small muted">
            Subtotal {formatMoney(subtotal)} · HST {formatMoney(hst)} · Total{' '}
            <strong>{formatMoney(subtotal + hst)}</strong>
          </span>
          <div className="row" style={{ gap: 8 }}>
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button
              onClick={save}
              loading={saving}
              disabled={form.contractorName.trim() === '' || form.lines.every((line) => line.description.trim() === '')}
            >
              <IconCheck size={16} />
              Save invoice
            </Button>
          </div>
        </div>
      }
    >
      <div className="stack">
        <ErrorNote message={error} />

        <div className="invoice-brand">
          <div className="invoice-logo">
            {form.logoUrl ? (
              <img src={form.logoUrl} alt="Contractor logo" />
            ) : (
              <IconReceipt size={26} />
            )}
          </div>
          <div className="invoice-brand-upload">
            <label className="btn btn-ghost btn-sm">
              <IconUpload size={15} />
              {uploading ? 'Uploading…' : form.logoUrl ? 'Replace logo' : 'Upload logo'}
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void uploadLogo(file)
                }}
              />
            </label>
            <span className="hint">Shown at the top of the branded invoice.</span>
          </div>
        </div>

        <div className="grid grid-2">
          <Field label="Invoice number">
            <input className="input" value={form.number} onChange={(event) => setForm({ ...form, number: event.target.value })} />
          </Field>
          <Field label="Contractor name">
            <input
              className="input"
              value={form.contractorName}
              onChange={(event) => setForm({ ...form, contractorName: event.target.value })}
            />
          </Field>
          <Field label="Business address">
            <input
              className="input"
              value={form.contractorAddress}
              onChange={(event) => setForm({ ...form, contractorAddress: event.target.value })}
            />
          </Field>
          <Field label="HST number">
            <input className="input" value={form.hstNumber} onChange={(event) => setForm({ ...form, hstNumber: event.target.value })} />
          </Field>
          <Field label="Email">
            <input
              className="input"
              type="email"
              value={form.contractorEmail}
              onChange={(event) => setForm({ ...form, contractorEmail: event.target.value })}
            />
          </Field>
          <Field label="Phone">
            <input className="input" value={form.contractorPhone} onChange={(event) => setForm({ ...form, contractorPhone: event.target.value })} />
          </Field>
          <Field label="HST rate (%)" hint="13 for Ontario HST.">
            <input
              className="input"
              type="number"
              min="0"
              step="0.5"
              value={form.hstRatePct}
              onChange={(event) => setForm({ ...form, hstRatePct: event.target.value })}
            />
          </Field>
          {form.invoiceId ? (
            <Field label="Status">
              <select
                className="select"
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value as InvoiceStatus })}
              >
                {INVOICE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {INVOICE_STATUS_META[status].label}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
        </div>

        <div className="contract-lines">
          <div className="contract-lines-head contract-lines-head-invoice">
            <span>Description</span>
            <span>Qty</span>
            <span>Unit price</span>
            <span className="contract-lines-total">Total</span>
            <span />
          </div>
          {form.lines.map((line, index) => (
            <div className="contract-line contract-line-invoice" key={line.lineId}>
              <input
                className="input"
                placeholder="Describe the work billed"
                value={line.description}
                onChange={(event) => setLine(index, { description: event.target.value })}
              />
              <input
                className="input"
                type="number"
                min="0"
                step="1"
                value={line.quantity}
                onChange={(event) => setLine(index, { quantity: Number(event.target.value) })}
              />
              <input
                className="input"
                type="number"
                min="0"
                step="0.01"
                value={line.unitPrice}
                onChange={(event) => setLine(index, { unitPrice: Number(event.target.value) })}
              />
              <span className="contract-line-total">{formatMoney(lineTotal(line.quantity, line.unitPrice))}</span>
              <button
                type="button"
                className="mform-assign-x"
                aria-label="Remove line"
                onClick={() => setForm((prev) => ({ ...prev, lines: prev.lines.filter((_, i) => i !== index) }))}
              >
                <IconX size={14} />
              </button>
            </div>
          ))}
          <Button variant="ghost" size="sm" onClick={() => setForm((prev) => ({ ...prev, lines: [...prev.lines, newLine()] }))}>
            <IconPlus size={15} />
            Add line
          </Button>
        </div>

        <Field label="Notes">
          <textarea className="textarea" rows={2} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
        </Field>

        <div className="invoice-totals">
          <div className="invoice-total-row">
            <span>Subtotal</span>
            <span>{formatMoney(subtotal)}</span>
          </div>
          <div className="invoice-total-row">
            <span>HST ({form.hstRatePct || 0}%)</span>
            <span>{formatMoney(hst)}</span>
          </div>
          <div className="invoice-total-row invoice-total-grand">
            <span>Total</span>
            <span>{formatMoney(subtotal + hst)}</span>
          </div>
        </div>
      </div>
    </Modal>
  )
}
