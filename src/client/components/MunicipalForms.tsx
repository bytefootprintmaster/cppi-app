import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useApi } from '../lib/useApi'
import { humanBytes } from '../lib/format'
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, Loading, Modal, useToast } from './ui'
import { IconCheck, IconDownload, IconExternal, IconFile, IconSparkle, IconX } from './icons'

/* ------------------------------- api shapes ------------------------------ */

type FactKey = 'owner' | 'rollNumber' | 'legalDescription' | 'zoning' | 'scopeMetrics' | 'notes'

interface Facts {
  owner?: string
  rollNumber?: string
  legalDescription?: string
  zoning?: string
  scopeMetrics?: string
  notes?: string
  updatedAt?: string
}

interface MunicipalForm {
  place: string
  placeName: string
  tier: 'local' | 'regional'
  docId: string
  title: string
  sourceUrl: string
  sourceType: 'page' | 'document'
  contentType?: string
  bytes?: number
  /** True when the entry is a real PDF whose fields can be filled. */
  fillable: boolean
}

interface FormsContext {
  siteId: string
  siteName: string
  place: string | null
  placeName: string | null
  region: { place: string; placeName: string } | null
  facts: Facts | null
  ontology: Record<string, string>
  forms: MunicipalForm[]
}

interface FieldInfo {
  name: string
  kind: 'text' | 'checkbox' | 'choice' | 'signature' | 'button' | 'unknown'
  options?: string[]
  value?: string
}

interface FormAnalysis {
  pageCount: number
  fields: FieldInfo[]
  flat: boolean
}

interface Assignment {
  name: string
  key: string
  value: string
}

interface AnalyzeResponse {
  place: string
  docId: string
  title: string
  analysis: FormAnalysis
  assignments: Assignment[]
  ontology: Record<string, string>
}

interface FillResponse {
  asset: { assetId: string; name: string; size?: number; uploadedAt: string }
  url: string
  filled: Assignment[]
  skipped: Assignment[]
}

/* -------------------------------- wording -------------------------------- */

/** The knowledge-base key behind each field, as a person would say it. */
const KEY_LABEL: Record<string, string> = {
  owner: 'Owner',
  rollNumber: 'Roll number',
  legalDescription: 'Legal description',
  zoning: 'Zoning',
  scopeMetrics: 'Scope metrics',
  address: 'Address',
  city: 'City / town',
  region: 'Region',
  postalCode: 'Postal code',
  country: 'Country',
  projectName: 'Project name',
  projectCode: 'Project code'
}

const FACT_INPUTS: Array<{ key: FactKey; label: string; hint?: string; multiline?: boolean }> = [
  { key: 'owner', label: 'Registered owner' },
  { key: 'rollNumber', label: 'Roll number', hint: 'Municipal assessment roll number' },
  { key: 'legalDescription', label: 'Legal description', multiline: true },
  { key: 'zoning', label: 'Zoning' },
  { key: 'scopeMetrics', label: 'Scope metrics', hint: 'Floor area, units, storeys — as a form asks for them' },
  { key: 'notes', label: 'Notes', multiline: true }
]

/* ------------------------------- component ------------------------------- */

/**
 * The Municipal forms tab: the permit, zoning and compliance PDFs published by
 * the project's town (and its upper-tier region), and the knowledge-base facts
 * that pre-fill them. A form is never filled silently — the matched values are
 * shown for confirmation, and the filled copy is saved as a project file.
 */
export function MunicipalForms({ siteId, canWrite }: { siteId: string; canWrite: boolean }) {
  const toast = useToast()
  const ctx = useApi<FormsContext>(`/forms/sites/${siteId}`)

  const [facts, setFacts] = useState<Facts>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The open form, its read-back fields, and the confirmed draft.
  const [target, setTarget] = useState<MunicipalForm | null>(null)
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null)
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [analyzing, setAnalyzing] = useState(false)
  const [filling, setFilling] = useState(false)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [result, setResult] = useState<FillResponse | null>(null)

  useEffect(() => {
    if (!ctx.data) return
    setFacts({ ...(ctx.data.facts ?? {}) })
  }, [ctx.data])

  const data = ctx.data
  const localForms = data?.forms.filter((form) => form.tier === 'local') ?? []
  const regionalForms = data?.forms.filter((form) => form.tier === 'regional') ?? []

  function setFact(key: FactKey, value: string) {
    setFacts((prev) => ({ ...prev, [key]: value }))
  }

  async function saveFacts() {
    setSaving(true)
    setError(null)
    try {
      const res = await api<{ facts: Facts; ontology: Record<string, string> }>(`/forms/sites/${siteId}/facts`, {
        method: 'PUT',
        body: facts
      })
      ctx.setData((prev) => (prev ? { ...prev, facts: res.facts, ontology: res.ontology } : prev))
      toast.success('Project facts saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the facts')
    } finally {
      setSaving(false)
    }
  }

  async function openForm(form: MunicipalForm) {
    setTarget(form)
    setAnalysis(null)
    setAssignments([])
    setResult(null)
    setDialogError(null)
    setAnalyzing(true)
    try {
      const res = await api<AnalyzeResponse>(`/forms/sites/${siteId}/analyze`, {
        method: 'POST',
        body: { place: form.place, docId: form.docId }
      })
      setAnalysis(res)
      setAssignments(res.assignments)
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : 'Could not read that form')
    } finally {
      setAnalyzing(false)
    }
  }

  function closeDialog() {
    if (filling) return
    setTarget(null)
    setAnalysis(null)
    setAssignments([])
    setResult(null)
    setDialogError(null)
  }

  async function fill() {
    if (!target) return
    setFilling(true)
    setDialogError(null)
    try {
      const res = await api<FillResponse>(`/forms/sites/${siteId}/fill`, {
        method: 'POST',
        body: { place: target.place, docId: target.docId, assignments }
      })
      setResult(res)
      toast.success(`Saved “${res.asset.name}” to this project.`)
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : 'Could not fill that form')
    } finally {
      setFilling(false)
    }
  }

  if (ctx.loading && !data) return <Loading label="Loading municipal forms…" />
  if (ctx.error && !data) return <ErrorNote message={ctx.error} />
  if (!data) return null

  return (
    <div className="stack">
      <ErrorNote message={error} />

      {!data.place ? (
        <div className="alert alert-info">
          No regulations are loaded for {data.siteName}’s city yet, so there are no municipal forms to link.{' '}
          <Link to="/regulations">Open the regulations library</Link> to see which jurisdictions are available.
        </div>
      ) : (
        <div className="alert alert-info">
          Forms published by <strong>{data.placeName}</strong>
          {data.region ? (
            <>
              {' '}
              and <strong>{data.region.placeName}</strong>
            </>
          ) : null}
          . Values from the project facts below are written into a form’s own fields, then saved as a project file.
        </div>
      )}

      {/* The knowledge base a form is filled from. */}
      <Card>
        <CardHeader
          title="Project facts"
          sub="The details municipal forms always ask for — kept once, reused on every form."
          action={
            canWrite ? (
              <Button onClick={saveFacts} loading={saving}>
                <IconCheck size={16} />
                Save facts
              </Button>
            ) : undefined
          }
        />
        <div className="card-body">
          <div className="grid grid-2">
            {FACT_INPUTS.map((entry) => (
              <div key={entry.key} className={entry.multiline ? 'mform-fact-wide' : undefined}>
                <Field label={entry.label} hint={entry.hint}>
                  {entry.multiline ? (
                    <textarea
                      className="textarea"
                      rows={2}
                      value={facts[entry.key] ?? ''}
                      disabled={!canWrite}
                      onChange={(event) => setFact(entry.key, event.target.value)}
                    />
                  ) : (
                    <input
                      className="input"
                      value={facts[entry.key] ?? ''}
                      disabled={!canWrite}
                      onChange={(event) => setFact(entry.key, event.target.value)}
                    />
                  )}
                </Field>
              </div>
            ))}
          </div>
          <p className="hint" style={{ margin: 0 }}>
            The project’s own address, name and code are used automatically and are not repeated here.
          </p>
        </div>
      </Card>

      {data.place && localForms.length === 0 && regionalForms.length === 0 ? (
        <Card>
          <Empty title="No forms have been ingested for this jurisdiction">
            {data.placeName}’s permit and zoning PDFs are crawled by <code>scripts/ingest_regulations.py</code>.
            Once a jurisdiction is ingested its forms appear here, ready to fill.
          </Empty>
        </Card>
      ) : null}

      {localForms.length > 0 ? (
        <FormList
          title={`${data.placeName} forms`}
          sub="Published by the town itself"
          forms={localForms}
          canWrite={canWrite}
          onFill={openForm}
        />
      ) : null}

      {regionalForms.length > 0 ? (
        <FormList
          title={`${data.region?.placeName} forms`}
          sub="Published by the upper-tier region"
          forms={regionalForms}
          canWrite={canWrite}
          onFill={openForm}
        />
      ) : null}

      {target ? (
        <Modal
          wide
          title={target.title}
          onClose={closeDialog}
          footer={
            result ? (
              <div className="mform-foot">
                <span className="small muted">
                  Saved to this project's files as “{result.asset.name}”
                </span>
                <div className="row" style={{ gap: 8 }}>
                  <Button variant="ghost" onClick={closeDialog}>
                    Done
                  </Button>
                  <a className="btn btn-primary" href={result.url} target="_blank" rel="noreferrer noopener">
                    <IconDownload size={16} />
                    Download filled PDF
                  </a>
                </div>
              </div>
            ) : (
              <div className="mform-foot">
                <span className="small muted">
                  {assignments.length} value{assignments.length === 1 ? '' : 's'} will be written
                </span>
                <div className="row" style={{ gap: 8 }}>
                  <Button variant="ghost" onClick={closeDialog} disabled={filling}>
                    Cancel
                  </Button>
                  <Button onClick={fill} loading={filling} disabled={assignments.length === 0}>
                    <IconSparkle size={16} />
                    Fill &amp; save
                  </Button>
                </div>
              </div>
            )
          }
        >
          {analyzing ? (
            <Loading label="Reading the form’s fields…" />
          ) : dialogError && !analysis ? (
            <ErrorNote message={dialogError} />
          ) : !analysis ? null : result ? (
            <div className="stack">
              <div className="alert alert-info">
                {result.filled.length} field{result.filled.length === 1 ? '' : 's'} filled and saved to the
                project. Review it before filing — auto-fill only writes values the project already holds.
              </div>
              <AssignmentList title="Filled" assignments={result.filled} />
              {result.skipped.length > 0 ? (
                <AssignmentList title="Left blank" assignments={result.skipped} muted />
              ) : null}
            </div>
          ) : (
            <div className="stack">
              <div className="row wrap" style={{ gap: 8 }}>
                <Badge tone="gray">
                  {analysis.analysis.pageCount} page{analysis.analysis.pageCount === 1 ? '' : 's'}
                </Badge>
                <Badge tone="blue">{analysis.analysis.fields.length} fields</Badge>
                <Badge tone="green">{assignments.length} matched</Badge>
              </div>

              {analysis.analysis.flat ? (
                <div className="alert alert-error">
                  This PDF has no fillable fields — it is a scan or a flattened form, so values cannot be written
                  into it. Download it and complete it by hand.
                </div>
              ) : assignments.length === 0 ? (
                <Empty title="Nothing could be matched automatically">
                  The form’s field names didn’t line up with the project facts. Add the values under{' '}
                  <strong>Project facts</strong>, or fill this one in a PDF reader.
                </Empty>
              ) : (
                <>
                  <p className="hint" style={{ margin: 0 }}>
                    Confirm the values below. Anything not listed is left blank because the project does not hold
                    it, or because a person must fill it (a date, a fee, a signature).
                  </p>
                  <div className="mform-assigns">
                    {assignments.map((assignment, index) => (
                      <div className="mform-assign" key={`${assignment.name}-${index}`}>
                        <div className="mform-assign-head">
                          <span className="mform-assign-key">{KEY_LABEL[assignment.key] ?? assignment.key}</span>
                          <span className="mform-assign-field" title={assignment.name}>
                            {assignment.name}
                          </span>
                          <button
                            type="button"
                            className="mform-assign-x"
                            aria-label={`Remove ${assignment.name}`}
                            onClick={() => setAssignments((prev) => prev.filter((_, i) => i !== index))}
                          >
                            <IconX size={14} />
                          </button>
                        </div>
                        {analysis.analysis.fields.find((field) => field.name === assignment.name)?.options ? (
                          <select
                            className="select"
                            value={assignment.value}
                            onChange={(event) =>
                              setAssignments((prev) =>
                                prev.map((item, i) => (i === index ? { ...item, value: event.target.value } : item))
                              )
                            }
                          >
                            {(
                              analysis.analysis.fields.find((field) => field.name === assignment.name)?.options ?? []
                            ).map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            className="input"
                            value={assignment.value}
                            onChange={(event) =>
                              setAssignments((prev) =>
                                prev.map((item, i) => (i === index ? { ...item, value: event.target.value } : item))
                              )
                            }
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}

              <ErrorNote message={dialogError} />
            </div>
          )}
        </Modal>
      ) : null}
    </div>
  )
}

/* --------------------------------- pieces -------------------------------- */

function FormList({
  title,
  sub,
  forms,
  canWrite,
  onFill
}: {
  title: string
  sub: string
  forms: MunicipalForm[]
  canWrite: boolean
  onFill: (form: MunicipalForm) => void
}) {
  return (
    <Card>
      <CardHeader title={title} sub={sub} />
      <div className="reg-docs">
        {forms.map((form) => (
          <div key={`${form.place}#${form.docId}`} className="reg-doc">
            <div className="reg-doc-icon">
              <IconFile size={18} />
            </div>
            <div className="reg-doc-main">
              <div className="reg-doc-head">
                <span className="reg-doc-title" style={{ cursor: 'default' }}>
                  {form.title}
                </span>
              </div>
              <div className="reg-doc-meta">
                <span>{form.sourceType === 'document' ? 'PDF' : 'Web page'}</span>
                {form.bytes ? (
                  <>
                    <span>·</span>
                    <span>{humanBytes(form.bytes)}</span>
                  </>
                ) : null}
                {!form.fillable ? (
                  <>
                    <span>·</span>
                    <span>Not fillable</span>
                  </>
                ) : null}
              </div>
            </div>
            <div className="reg-doc-actions">
              <Button
                size="sm"
                disabled={!canWrite || !form.fillable}
                title={
                  !form.fillable
                    ? 'This entry is not a fillable PDF'
                    : !canWrite
                      ? 'You do not have permission to add files to this project'
                      : undefined
                }
                onClick={() => onFill(form)}
              >
                <IconSparkle size={15} />
                Auto-fill
              </Button>
              <a className="btn btn-ghost btn-sm" href={form.sourceUrl} target="_blank" rel="noreferrer noopener">
                <IconExternal size={15} />
                Source
              </a>
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

function AssignmentList({
  title,
  assignments,
  muted = false
}: {
  title: string
  assignments: Assignment[]
  muted?: boolean
}) {
  if (assignments.length === 0) return null
  return (
    <div className="mform-result-group">
      <div className="mform-result-title">
        {title}
        <Badge tone={muted ? 'gray' : 'green'}>{assignments.length}</Badge>
      </div>
      <dl className="mform-result">
        {assignments.map((assignment, index) => (
          <div className="mform-result-row" key={`${assignment.name}-${index}`}>
            <dt>{KEY_LABEL[assignment.key] ?? assignment.name}</dt>
            <dd>{assignment.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
