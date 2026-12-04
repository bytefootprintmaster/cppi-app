import { useState } from 'react'
import { api } from '../lib/api'
import { useApi } from '../lib/useApi'
import { formatDateTime, humanBytes } from '../lib/format'
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Loading, useConfirm, useToast } from './ui'
import { IconCopy, IconDownload, IconFile, IconInbox, IconRefresh } from './icons'

/* ------------------------------- api shapes ------------------------------ */

interface Attachment {
  name: string
  contentType?: string
  size?: number
  assetId: string
}

interface Message {
  emailId: string
  from: string
  fromName?: string
  to: string
  subject?: string
  text?: string
  attachments: Attachment[]
  status: 'filed' | 'rejected'
  receivedAt: string
}

interface InboundContext {
  siteId: string
  siteName: string
  alias: string
  domain: string
  messages: Message[]
}

/* ------------------------------- component ------------------------------- */

/**
 * The Email tab: the project's own inbound address, and what has arrived on it.
 * Mail sent to the alias is filed as project files and recorded as a remark; this
 * view shows the log. The alias is random, so it is shown with a copy button
 * rather than anything a person would be expected to remember.
 */
export function InboundEmail({ siteId, canWrite }: { siteId: string; canWrite: boolean }) {
  const toast = useToast()
  const confirm = useConfirm()
  const ctx = useApi<InboundContext>(`/inbound/sites/${siteId}`)
  const [rotating, setRotating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [openingId, setOpeningId] = useState<string | null>(null)

  const data = ctx.data

  async function copyAlias() {
    if (!data) return
    try {
      await navigator.clipboard.writeText(data.alias)
      setCopied(true)
      toast.success('Address copied.')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Could not copy — select the address and copy it by hand.')
    }
  }

  async function rotate() {
    const ok = await confirm({
      title: 'New email address',
      message: 'This project will get a new inbound address. The current one stops working immediately.',
      confirmLabel: 'Issue a new address'
    })
    if (!ok) return
    setRotating(true)
    setError(null)
    try {
      const res = await api<{ alias: string }>(`/inbound/sites/${siteId}/alias`, { method: 'POST' })
      ctx.setData((prev) => (prev ? { ...prev, alias: res.alias } : prev))
      toast.success('A new address was issued.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not issue a new address')
    } finally {
      setRotating(false)
    }
  }

  async function openAttachment(assetId: string) {
    setOpeningId(assetId)
    setError(null)
    try {
      const res = await api<{ url: string }>(`/sites/${siteId}/assets/${assetId}/url`)
      window.open(res.url, '_blank', 'noopener')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open that file')
    } finally {
      setOpeningId(null)
    }
  }

  if (ctx.loading && !data) return <Loading label="Loading inbound email…" />
  if (!data) {
    // A 402 from the feature gate names the phase the feature arrives on.
    const gate = ctx.error && /plan/i.test(ctx.error)
    return gate ? (
      <div className="alert alert-info">
        Inbound project email is part of a higher plan. Ask an administrator to upgrade this workspace to set up a
        project address.
      </div>
    ) : (
      <ErrorNote message={ctx.error} />
    )
  }

  return (
    <div className="stack">
      <ErrorNote message={error} />

      <Card>
        <CardHeader
          title="Project email address"
          sub="Send files, photos or notes here and they are filed against this project automatically."
          action={
            canWrite ? (
              <Button variant="ghost" onClick={rotate} loading={rotating}>
                <IconRefresh size={16} />
                New address
              </Button>
            ) : undefined
          }
        />
        <div className="card-body">
          <div className="inbound-alias">
            <IconInbox size={18} />
            <code className="inbound-alias-value">{data.alias}</code>
            <Button size="sm" variant="ghost" onClick={copyAlias}>
              <IconCopy size={15} />
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <p className="hint" style={{ marginTop: 10, marginBottom: 0 }}>
            Anything sent to this address lands in the project's files and notes. The address is unique to this
            project — anyone you give it to can add to it, so share it only with people working on {data.siteName}.
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader title="Received" sub="Messages delivered to this project's address." />
        {data.messages.length === 0 ? (
          <Empty title="Nothing has arrived yet">
            When a message is sent to <strong>{data.alias}</strong>, its attachments are filed as project files and
            its contents are added as a note.
          </Empty>
        ) : (
          <div className="inbound-list">
            {data.messages.map((message) => (
              <div key={message.emailId} className="inbound-row">
                <div className="inbound-row-main">
                  <div className="inbound-row-head">
                    <span className="inbound-row-subject">{message.subject || '(no subject)'}</span>
                    <Badge tone={message.status === 'filed' ? 'green' : 'red'}>{message.status}</Badge>
                  </div>
                  <div className="inbound-row-meta">
                    <span>{message.fromName ? `${message.fromName} · ${message.from}` : message.from}</span>
                    <span>·</span>
                    <span>{formatDateTime(message.receivedAt)}</span>
                  </div>
                  {message.text ? <p className="inbound-row-text">{message.text}</p> : null}
                  {message.attachments.length > 0 ? (
                    <div className="inbound-files">
                      {message.attachments.map((attachment) => (
                        <button
                          key={attachment.assetId}
                          type="button"
                          className="inbound-file"
                          onClick={() => openAttachment(attachment.assetId)}
                          disabled={openingId === attachment.assetId}
                        >
                          <IconFile size={15} />
                          <span className="inbound-file-name">{attachment.name}</span>
                          {attachment.size ? <span className="inbound-file-size">{humanBytes(attachment.size)}</span> : null}
                          <IconDownload size={14} />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
