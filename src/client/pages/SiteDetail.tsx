import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent
} from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useApi } from '../lib/useApi'
import { useAuth } from '../lib/auth'
import { formatDate, formatDateTime, formatMoney, humanBytes, relativeTime } from '../lib/format'
import { recordSiteVisit } from '../lib/recent'
import { PageBody, PageHeader } from '../components/Layout'
import { SiteFormModal } from '../components/SiteForm'
import { MunicipalForms } from '../components/MunicipalForms'
import { InboundEmail } from '../components/InboundEmail'
import { Contractor } from '../components/Contractor'
import { Uploader } from '../components/Uploader'
import { MapView, type MapSite } from '../components/MapView'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  CardMenu,
  Empty,
  ErrorNote,
  Field,
  Loading,
  MilestoneStatusBadge,
  Modal,
  Progress,
  SiteStatusBadge,
  StageStatusBadge,
  TabPanel,
  Tabs,
  useConfirm,
  useToast
} from '../components/ui'
import {
  IconAlert,
  IconBuilding,
  IconChat,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconDownload,
  IconEdit,
  IconFile,
  IconFolder,
  IconGrip,
  IconImage,
  IconLayers,
  IconMapPin,
  IconPlus,
  IconSearch,
  IconTag,
  IconTrash,
  IconUpload,
  IconX
} from '../components/icons'
import type { BudgetSummary } from '../../server/services'
import type {
  AssetFolderRecord,
  AssetRecord,
  BudgetCategoryRecord,
  BudgetGroup,
  BudgetLineRecord,
  DocumentIntelligenceRecord,
  EvidenceClass,
  FindingKind,
  FindingRecord,
  FindingSeverity,
  MilestoneRecord,
  MilestoneStatus,
  RemarkRecord,
  SiteRecord,
  StageRecord,
  StageStatus,
  TimelineEvent,
  TimelineEventKind,
  VerificationStatus
} from '../../server/types'

interface SiteDetailResponse {
  site: SiteRecord
  stages: StageRecord[]
  milestones: MilestoneRecord[]
  /** Budget data only travels to users who may see costs. */
  budgetLines?: BudgetLineRecord[]
  budgetCategories?: BudgetCategoryRecord[]
  budget?: BudgetSummary
  progress: {
    stages: number
    stagesCompleted: number
    milestones: number
    milestonesCompleted: number
    percent: number
  }
}

const EMPTY_BUDGET: BudgetSummary = {
  groups: [],
  lines: 0,
  budgeted: 0,
  spent: 0,
  hst: 0,
  paid: 0,
  remaining: 0,
  percentUsed: 0
}

const STAGE_STATUS_OPTIONS: StageStatus[] = ['not_started', 'in_progress', 'completed', 'blocked']
const MILESTONE_STATUS_OPTIONS: MilestoneStatus[] = ['pending', 'in_progress', 'completed']

const BUDGET_GROUPS: Array<{ value: BudgetGroup; label: string }> = [
  { value: 'land', label: 'Land' },
  { value: 'soft', label: 'Soft costs' },
  { value: 'hard', label: 'Hard costs' }
]

const BUDGET_GROUP_LABEL: Record<BudgetGroup, string> = { land: 'Land', soft: 'Soft costs', hard: 'Hard costs' }

/* ---- document intelligence labels (spec sections 2, 5, 6) ---- */

const EVIDENCE_LABEL: Record<EvidenceClass, string> = {
  land_survey: 'Land & survey',
  design: 'Design',
  engineering: 'Engineering',
  permit_approval: 'Permit & approvals',
  contractor_compliance: 'Contractor compliance',
  procurement_quote: 'Quotation',
  executed_contract: 'Executed contract',
  commencement: 'Commencement',
  construction_progress: 'Construction progress',
  inspection_verification: 'Inspection',
  financial_payment: 'Financial',
  completion_occupancy: 'Completion & occupancy'
}

const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  verified: 'Verified',
  extracted: 'Extracted',
  ai_interpretation: 'AI interpretation'
}

const VERIFICATION_TONE: Record<VerificationStatus, 'green' | 'blue' | 'amber'> = {
  verified: 'green',
  extracted: 'blue',
  ai_interpretation: 'amber'
}

const FINDING_KIND_LABEL: Record<FindingKind, string> = {
  missing_document: 'Missing document',
  expiring_certificate: 'Expiring certificate',
  unsigned_quotation: 'Unsigned quotation',
  unapproved_change: 'Unapproved change',
  missing_inspection: 'Missing inspection',
  inconsistency: 'Inconsistency'
}

const FINDING_SEVERITY_TONE: Record<FindingSeverity, 'red' | 'amber' | 'gray'> = {
  high: 'red',
  medium: 'amber',
  low: 'gray'
}

type Tab =
  | 'overview'
  | 'timeline'
  | 'framework'
  | 'budget'
  | 'files'
  | 'forms'
  | 'contractor'
  | 'email'
  | 'remarks'
  | 'findings'

const TAB_KEYS: Tab[] = [
  'overview',
  'timeline',
  'framework',
  'budget',
  'files',
  'forms',
  'contractor',
  'email',
  'remarks',
  'findings'
]

export function SiteDetailPage() {
  const { siteId = '' } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const requestedTab = searchParams.get('tab')
  const focusAssetId = searchParams.get('assetId') ?? undefined
  const [tab, setTab] = useState<Tab>('overview')
  const [editing, setEditing] = useState(false)
  const { data, error, loading, reload } = useApi<SiteDetailResponse>(`/sites/${siteId}`)
  const confirm = useConfirm()
  const toast = useToast()

  const isAdmin = user?.role === 'admin'
  const canWrite = isAdmin || user?.permissions?.uploadFiles === true
  const canDownload = isAdmin || user?.permissions?.downloadFiles !== false
  const canEditDetails = isAdmin || user?.permissions?.editDetails === true
  const canViewBudget = isAdmin || user?.permissions?.viewBudget === true

  useEffect(() => {
    if (TAB_KEYS.includes(requestedTab as Tab)) {
      setTab(requestedTab as Tab)
    }
  }, [requestedTab])

  useEffect(() => {
    if (data?.site.name) document.title = `${data.site.name} · CPPI`
  }, [data?.site.name])

  // Opening a project is the one moment that says "this is what I am working on".
  // Recorded here rather than at each link so every way in — tracker, list,
  // search, map, chat or a pasted URL — counts the same.
  const currentSiteId = data?.site.siteId
  const userId = user?.userId
  useEffect(() => {
    if (currentSiteId) recordSiteVisit(userId, currentSiteId)
  }, [userId, currentSiteId])

  async function removeSite() {
    if (!data) return
    const ok = await confirm({
      title: 'Delete project',
      message: `Delete "${data.site.name}" and all of its files? Photos, documents and remarks cannot be recovered.`,
      confirmLabel: 'Delete project'
    })
    if (!ok) return
    try {
      await api(`/sites/${data.site.siteId}`, { method: 'DELETE' })
      toast.success(`"${data.site.name}" was deleted.`)
      navigate('/sites')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the project')
    }
  }

  if (loading && !data) return <Loading />
  if (error && !data) {
    return (
      <PageBody>
        <ErrorNote message={error} />
        <Link className="btn btn-ghost" to="/sites">
          Back to projects
        </Link>
      </PageBody>
    )
  }
  if (!data) return null

  const { site, stages, milestones, progress } = data
  const budgetLines = data.budgetLines ?? []
  const budgetCategories = data.budgetCategories ?? []
  const budget = data.budget ?? EMPTY_BUDGET

  return (
    <>
      <PageHeader
        title={site.name}
        subtitle={[site.code, site.location].filter(Boolean).join(' · ') || 'No code or location set'}
        actions={
          <>
            <Link className="btn btn-ghost" to="/sites">
              <IconBuilding size={16} />
              All projects
            </Link>
            <Link className="btn btn-ghost" to={`/chat?siteId=${encodeURIComponent(site.siteId)}`}>
              <IconChat size={16} />
              Ask assistant
            </Link>
            {canEditDetails ? (
              <Button variant="ghost" onClick={() => setEditing(true)}>
                Edit details
              </Button>
            ) : null}
            {isAdmin ? (
              <Button variant="danger" onClick={removeSite}>
                <IconTrash size={16} />
                Delete
              </Button>
            ) : null}
          </>
        }
      />

      <PageBody>
        <div className="row wrap" style={{ marginBottom: 18, gap: 12 }}>
          <SiteStatusBadge status={site.status} />
          <Badge tone="gray">
            {progress.milestonesCompleted}/{progress.milestones} milestones
          </Badge>
          <Badge tone="gray">
            {progress.stagesCompleted}/{progress.stages} stages
          </Badge>
          {canViewBudget && budget.lines > 0 ? (
            <Badge tone="blue">Budget {formatMoney(budget.budgeted, { compact: true })}</Badge>
          ) : null}
        </div>

        <Tabs
          id="site-tabs"
          tabs={(
            [
              ['overview', 'Overview'],
              ['timeline', 'Timeline'],
              ['framework', 'Framework'],
              ['budget', 'Budget'],
              ['files', 'Files'],
              ['forms', 'Forms'],
              ['contractor', 'Contractor'],
              ['email', 'Email'],
              ['findings', 'Findings'],
              ['remarks', 'Remarks']
            ] as Array<[Tab, string]>
          )
            .filter(([key]) => key !== 'budget' || canViewBudget)
            .map(([key, label]) => ({ key, label }))}
          value={tab}
          onChange={setTab}
          className="site-tabs"
        />

        <TabPanel id="site-tabs" activeKey={tab}>
          {tab === 'overview' ? (
            <OverviewTab
              site={site}
              progress={progress}
              budget={budget}
              isAdmin={isAdmin}
              canViewBudget={canViewBudget}
              onChanged={reload}
            />
          ) : null}
          {tab === 'timeline' ? <TimelineTab siteId={site.siteId} /> : null}
          {tab === 'framework' ? (
            <FrameworkTab
              siteId={site.siteId}
              stages={stages}
              milestones={milestones}
              isAdmin={canEditDetails}
              onChanged={reload}
            />
          ) : null}
          {tab === 'budget' ? (
            <BudgetTab
              siteId={site.siteId}
              lines={budgetLines}
              categories={budgetCategories}
              summary={budget}
              isAdmin={canEditDetails}
              onChanged={reload}
            />
          ) : null}
          {tab === 'files' ? (
            <FilesTab
              siteId={site.siteId}
              canWrite={canWrite}
              canDownload={canDownload}
              isAdmin={isAdmin}
              focusAssetId={focusAssetId}
            />
          ) : null}
          {tab === 'forms' ? <MunicipalForms siteId={site.siteId} canWrite={canWrite} /> : null}
          {tab === 'contractor' ? (
            <Contractor siteId={site.siteId} canWrite={canWrite} isAdmin={isAdmin} />
          ) : null}
          {tab === 'email' ? <InboundEmail siteId={site.siteId} canWrite={canWrite} /> : null}
          {tab === 'findings' ? <FindingsTab siteId={site.siteId} isAdmin={isAdmin} /> : null}
          {tab === 'remarks' ? <RemarksTab siteId={site.siteId} stages={stages} canWrite={canWrite} /> : null}
        </TabPanel>
      </PageBody>

      {editing ? (
        <SiteFormModal
          site={site}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            void reload()
          }}
        />
      ) : null}
    </>
  )
}

/* ------------------------------- overview -------------------------------- */

function OverviewTab({
  site,
  progress,
  budget,
  isAdmin,
  canViewBudget,
  onChanged
}: {
  site: SiteRecord
  progress: SiteDetailResponse['progress']
  budget: BudgetSummary
  isAdmin: boolean
  canViewBudget: boolean
  onChanged: () => void
}) {
  const [locating, setLocating] = useState(false)
  const [locateError, setLocateError] = useState<string | null>(null)
  const hasPin = typeof site.lat === 'number' && typeof site.lng === 'number'

  const facts: Array<[string, string]> = [
    ['Address', site.location || '—'],
    ['Coordinates', hasPin ? `${site.lat!.toFixed(5)}, ${site.lng!.toFixed(5)}` : 'Not placed'],
    ['Start date', formatDate(site.startDate)],
    ['Target completion', formatDate(site.targetDate)],
    ...(canViewBudget
      ? ([
          ['Total budget', budget.lines > 0 ? formatMoney(budget.budgeted) : '—'],
          ['Spent to date', budget.lines > 0 ? formatMoney(budget.spent) : '—']
        ] as Array<[string, string]>)
      : []),
    ['Created', formatDate(site.createdAt)],
    ['Last updated', formatDateTime(site.updatedAt)]
  ]

  const mapSite: MapSite = {
    siteId: site.siteId,
    name: site.name,
    code: site.code,
    location: site.location,
    city: site.city,
    status: site.status,
    lat: site.lat as number,
    lng: site.lng as number,
    budgeted: canViewBudget ? budget.budgeted : undefined
  }

  async function locate() {
    setLocating(true)
    setLocateError(null)
    try {
      await api(`/sites/${site.siteId}/geocode`, { method: 'POST' })
      onChanged()
    } catch (err) {
      setLocateError(err instanceof Error ? err.message : 'Could not locate this project')
    } finally {
      setLocating(false)
    }
  }

  return (
    <>
      <div className="grid grid-2">
        <Card>
          <CardHeader title="Progress" sub="Milestones drive completion; stages are the fallback" />
          <div className="card-body">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <span className="small muted">Overall completion</span>
              <strong>{progress.percent}%</strong>
            </div>
            <Progress percent={progress.percent} />
            <div className="grid grid-2" style={{ marginTop: 18 }}>
              <div>
                <div className="kpi-label">Milestones</div>
                <div className="kpi-value kpi-value-sm">
                  {progress.milestonesCompleted}
                  <span className="muted">/{progress.milestones}</span>
                </div>
              </div>
              <div>
                <div className="kpi-label">Stages</div>
                <div className="kpi-value kpi-value-sm">
                  {progress.stagesCompleted}
                  <span className="muted">/{progress.stages}</span>
                </div>
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Project details" />
          <div className="card-body">
            <div className="grid grid-2">
              {facts.map(([label, value]) => (
                <div key={label} style={{ marginBottom: 14 }}>
                  <div className="kpi-label">{label}</div>
                  <div style={{ fontWeight: 600, marginTop: 3 }}>{value}</div>
                </div>
              ))}
            </div>
            {site.description ? (
              <div style={{ marginTop: 4 }}>
                <div className="kpi-label">Description</div>
                <p className="muted" style={{ marginTop: 6 }}>
                  {site.description}
                </p>
              </div>
            ) : null}
          </div>
        </Card>
      </div>

      <Card className="map-card">
        <CardHeader
          title="Location"
          sub={site.location || 'No address set'}
          action={
            isAdmin && (site.address || site.city || site.location) ? (
              <Button variant="ghost" size="sm" loading={locating} onClick={locate}>
                <IconMapPin size={16} />
                {hasPin ? 'Locate again' : 'Locate on map'}
              </Button>
            ) : undefined
          }
        />
        <div className="card-body">
          {locateError ? <ErrorNote message={locateError} /> : null}
          {hasPin ? (
            <>
              <MapView sites={[mapSite]} mode="single" height={300} />
              {site.geocodeLabel ? (
                <div className="small muted map-credit">Matched: {site.geocodeLabel}</div>
              ) : null}
            </>
          ) : (
            <div className="empty-inline">
              {site.address || site.city || site.location
                ? isAdmin
                  ? 'This project has no map pin yet — use "Locate on map" to place it.'
                  : 'This project has no map pin yet.'
                : 'Add an address to this project to place it on the map.'}
            </div>
          )}
        </div>
      </Card>
    </>
  )
}

/* ------------------------------- framework -------------------------------- */

function FrameworkTab({
  siteId,
  stages,
  milestones,
  isAdmin,
  onChanged
}: {
  siteId: string
  stages: StageRecord[]
  milestones: MilestoneRecord[]
  isAdmin: boolean
  onChanged: () => void
}) {
  const [stageModal, setStageModal] = useState<{ stage: StageRecord | null } | null>(null)
  const [milestoneModal, setMilestoneModal] = useState<{ milestone: MilestoneRecord | null; stageId?: string } | null>(
    null
  )
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const confirm = useConfirm()

  async function run(fn: () => Promise<unknown>, id: string) {
    setBusyId(id)
    setError(null)
    try {
      await fn()
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="stack">
      <ErrorNote message={error} />

      <div className="row-between">
        <div>
          <h2>Development framework</h2>
          <p className="small muted">Stages group the work; milestones mark what must be delivered.</p>
        </div>
        {isAdmin ? (
          <div className="row" style={{ gap: 8 }}>
            <Button
              variant={stages.length === 0 ? 'primary' : 'ghost'}
              loading={busyId === 'framework'}
              onClick={() =>
                void run(
                  () => api(`/sites/${siteId}/framework`, { method: 'POST' }),
                  'framework'
                )
              }
            >
              {stages.length === 0 ? 'Apply standard framework' : 'Add missing stages'}
            </Button>
            <Button variant="ghost" onClick={() => setStageModal({ stage: null })}>
              <IconPlus size={16} />
              Add stage
            </Button>
          </div>
        ) : null}
      </div>

      {stages.length === 0 ? (
        <Card>
          <Empty title="No stages defined">
            {isAdmin
              ? 'Apply the standard framework to get every stage and milestone for a build, then tailor it to this project.'
              : 'The administrator has not defined the development framework yet.'}
          </Empty>
        </Card>
      ) : (
        stages.map((stage) => {
          const stageMilestones = milestones.filter((m) => m.stageId === stage.stageId)
          return (
            <Card key={stage.stageId}>
              <CardHeader
                title={stage.name}
                sub={[stage.description, `${stageMilestones.length} milestone(s)`].filter(Boolean).join(' · ')}
                action={
                  <div className="row">
                    <StageStatusBadge status={stage.status} />
                    {isAdmin ? (
                      <CardMenu
                        items={[
                          {
                            label: 'Add milestone',
                            icon: <IconPlus size={14} />,
                            onClick: () => setMilestoneModal({ milestone: null, stageId: stage.stageId })
                          },
                          {
                            label: 'Edit stage',
                            icon: <IconEdit size={14} />,
                            onClick: () => setStageModal({ stage })
                          },
                          {
                            label: 'Delete stage',
                            icon: <IconTrash size={14} />,
                            danger: true,
                            onClick: () => {
                              void (async () => {
                                const ok = await confirm({
                                  title: 'Delete stage',
                                  message: `Delete "${stage.name}" and every milestone inside it?`,
                                  confirmLabel: 'Delete stage'
                                })
                                if (!ok) return
                                await run(
                                  () => api(`/sites/${siteId}/stages/${stage.stageId}`, { method: 'DELETE' }),
                                  stage.stageId
                                )
                              })()
                            }
                          }
                        ]}
                      />
                    ) : null}
                  </div>
                }
              />

              {stageMilestones.length === 0 ? (
                <div className="card-body small muted">No milestones yet.</div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Milestone</th>
                        <th>Due</th>
                        <th>Status</th>
                        {isAdmin ? <th /> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {stageMilestones.map((m) => (
                        <tr key={m.milestoneId}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{m.name}</div>
                            {m.description ? <div className="small muted">{m.description}</div> : null}
                          </td>
                          <td className="small">{formatDate(m.dueDate)}</td>
                          <td>
                            {isAdmin ? (
                              <select
                                className="select status-select"
                                aria-label={`Status for ${m.name}`}
                                value={m.status}
                                disabled={busyId === m.milestoneId}
                                onChange={(e) =>
                                  void run(
                                    () =>
                                      api(`/sites/${siteId}/milestones/${m.milestoneId}`, {
                                        method: 'PATCH',
                                        body: { status: e.target.value }
                                      }),
                                    m.milestoneId
                                  )
                                }
                              >
                                {MILESTONE_STATUS_OPTIONS.map((s) => (
                                  <option key={s} value={s}>
                                    {s.replace('_', ' ')}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <MilestoneStatusBadge status={m.status} />
                            )}
                          </td>
                        {isAdmin ? (
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <CardMenu
                              items={[
                                {
                                  label: 'Edit milestone',
                                  icon: <IconEdit size={14} />,
                                  onClick: () => setMilestoneModal({ milestone: m, stageId: stage.stageId })
                                },
                                {
                                  label: 'Delete milestone',
                                  icon: <IconTrash size={14} />,
                                  danger: true,
                                  onClick: () => {
                                    void (async () => {
                                      const ok = await confirm({
                                        title: 'Delete milestone',
                                        message: `Delete "${m.name}"? Progress against this stage will be recalculated.`,
                                        confirmLabel: 'Delete milestone'
                                      })
                                      if (!ok) return
                                      await run(
                                        () => api(`/sites/${siteId}/milestones/${m.milestoneId}`, { method: 'DELETE' }),
                                        m.milestoneId
                                      )
                                    })()
                                  }
                                }
                              ]}
                            />
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </Card>
          )
        })
      )}

      {stageModal ? (
        <StageFormModal
          siteId={siteId}
          stage={stageModal.stage}
          nextOrder={stages.length}
          onClose={() => setStageModal(null)}
          onSaved={() => {
            setStageModal(null)
            onChanged()
          }}
        />
      ) : null}

      {milestoneModal ? (
        <MilestoneFormModal
          siteId={siteId}
          stages={stages}
          milestone={milestoneModal.milestone}
          defaultStageId={milestoneModal.stageId}
          nextOrder={milestones.length}
          onClose={() => setMilestoneModal(null)}
          onSaved={() => {
            setMilestoneModal(null)
            onChanged()
          }}
        />
      ) : null}
    </div>
  )
}

function StageFormModal({
  siteId,
  stage,
  nextOrder,
  onClose,
  onSaved
}: {
  siteId: string
  stage: StageRecord | null
  nextOrder: number
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState(stage?.name ?? '')
  const [description, setDescription] = useState(stage?.description ?? '')
  const [status, setStatus] = useState<StageStatus>(stage?.status ?? 'not_started')
  const [startDate, setStartDate] = useState(stage?.startDate ?? '')
  const [endDate, setEndDate] = useState(stage?.endDate ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('Stage name is required')
      return
    }
    setBusy(true)
    setError(null)
    const body = {
      name: name.trim(),
      description: description.trim() || undefined,
      status,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      order: stage?.order ?? nextOrder
    }
    try {
      if (stage) await api(`/sites/${siteId}/stages/${stage.stageId}`, { method: 'PATCH', body })
      else await api(`/sites/${siteId}/stages`, { method: 'POST', body })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the stage')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={stage ? 'Edit stage' : 'New stage'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button form="stage-form" type="submit" loading={busy}>
            Save stage
          </Button>
        </>
      }
    >
      <form id="stage-form" onSubmit={submit}>
        {error ? <div className="alert alert-error" style={{ marginBottom: 14 }}>{error}</div> : null}
        <Field label="Stage name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Foundation" />
        </Field>
        <Field label="Description">
          <textarea
            className="textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Scope of works for this stage"
          />
        </Field>
        <div className="grid grid-2">
          <Field label="Status">
            <select className="select" value={status} onChange={(e) => setStatus(e.target.value as StageStatus)}>
              {STAGE_STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ')}
                </option>
              ))}
            </select>
          </Field>
          <div />
        </div>
        <div className="grid grid-2">
          <Field label="Start date">
            <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="End date">
            <input className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
        </div>
      </form>
    </Modal>
  )
}

function MilestoneFormModal({
  siteId,
  stages,
  milestone,
  defaultStageId,
  nextOrder,
  onClose,
  onSaved
}: {
  siteId: string
  stages: StageRecord[]
  milestone: MilestoneRecord | null
  defaultStageId?: string
  nextOrder: number
  onClose: () => void
  onSaved: () => void
}) {
  const [stageId, setStageId] = useState(milestone?.stageId ?? defaultStageId ?? stages[0]?.stageId ?? '')
  const [name, setName] = useState(milestone?.name ?? '')
  const [description, setDescription] = useState(milestone?.description ?? '')
  const [dueDate, setDueDate] = useState(milestone?.dueDate ?? '')
  const [status, setStatus] = useState<MilestoneStatus>(milestone?.status ?? 'pending')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!stageId) {
      setError('Create a stage before adding milestones')
      return
    }
    if (!name.trim()) {
      setError('Milestone name is required')
      return
    }
    setBusy(true)
    setError(null)
    const body = {
      stageId,
      name: name.trim(),
      description: description.trim() || undefined,
      dueDate: dueDate || undefined,
      status,
      order: milestone?.order ?? nextOrder
    }
    try {
      if (milestone) await api(`/sites/${siteId}/milestones/${milestone.milestoneId}`, { method: 'PATCH', body })
      else await api(`/sites/${siteId}/milestones`, { method: 'POST', body })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the milestone')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={milestone ? 'Edit milestone' : 'New milestone'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button form="milestone-form" type="submit" loading={busy}>
            Save milestone
          </Button>
        </>
      }
    >
      <form id="milestone-form" onSubmit={submit}>
        {error ? <div className="alert alert-error" style={{ marginBottom: 14 }}>{error}</div> : null}
        <Field label="Stage">
          <select className="select" value={stageId} onChange={(e) => setStageId(e.target.value)}>
            {stages.map((s) => (
              <option key={s.stageId} value={s.stageId}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Milestone name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Slab poured" />
        </Field>
        <Field label="Description">
          <textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid grid-2">
          <Field label="Due date">
            <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
          <Field label="Status">
            <select className="select" value={status} onChange={(e) => setStatus(e.target.value as MilestoneStatus)}>
              {MILESTONE_STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ')}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </form>
    </Modal>
  )
}

/* --------------------------------- budget --------------------------------- */

const BUDGET_GROUP_ORDER: BudgetGroup[] = ['land', 'soft', 'hard']

const GROUP_INDEX: Record<BudgetGroup, number> = { land: 0, soft: 1, hard: 2 }

type BudgetFilter = 'all' | 'over' | 'uncategorised'

const BUDGET_FILTERS: Array<{ value: BudgetFilter; label: string }> = [
  { value: 'all', label: 'All items' },
  { value: 'over', label: 'Over budget' },
  { value: 'uncategorised', label: 'Uncategorised' }
]

/** Spreadsheet columns the importer reads and the exporter writes. */
const IMPORT_COLUMNS = ['group', 'category', 'code', 'name', 'budget', 'spent', 'hst']

const GROUP_ALIASES: Record<string, BudgetGroup> = {
  land: 'land',
  soft: 'soft',
  'soft cost': 'soft',
  'soft costs': 'soft',
  hard: 'hard',
  'hard cost': 'hard',
  'hard costs': 'hard'
}

interface ImportRow {
  group: BudgetGroup
  category?: string
  code?: string
  name: string
  budget: number
  spent: number
  hst: number
}

/** One node of the tree: a category and the cost lines filed under it. */
interface BudgetBucket {
  /** null is the group's uncategorised bucket. */
  categoryId: string | null
  name: string
  description?: string
  group: BudgetGroup
  lines: BudgetLineRecord[]
  budget: number
  spent: number
  hst: number
}

const bucketKey = (bucket: BudgetBucket) => bucket.categoryId ?? `${bucket.group}:__none`

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

function sumLines(rows: BudgetLineRecord[], pick: (line: BudgetLineRecord) => number): number {
  return round2(rows.reduce((total, line) => total + pick(line), 0))
}

function compareLines(a: BudgetLineRecord, b: BudgetLineRecord): number {
  if (a.group !== b.group) return GROUP_INDEX[a.group] - GROUP_INDEX[b.group]
  if (a.order !== b.order) return a.order - b.order
  return a.name.localeCompare(b.name)
}

function normalizeGroup(raw: string): BudgetGroup | null {
  return GROUP_ALIASES[raw.trim().toLowerCase()] ?? null
}

/** Split one CSV/TSV line, honouring "quoted, fields" and "" escapes. */
function parseCsvLine(raw: string): string[] {
  const cells: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index]
    if (quoted) {
      if (char === '"') {
        if (raw[index + 1] === '"') {
          cell += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        cell += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === ',' || char === '\t') {
      cells.push(cell)
      cell = ''
    } else {
      cell += char
    }
  }
  cells.push(cell)
  return cells
}

function csvEscape(value: string | number): string {
  const text = String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * Fold the flat cost lines into the tree the tab renders. A line whose category
 * has been deleted falls back to its group's uncategorised bucket, so a cost can
 * never silently vanish from the budget.
 */
function buildBuckets(
  group: BudgetGroup,
  lines: BudgetLineRecord[],
  categories: BudgetCategoryRecord[]
): BudgetBucket[] {
  const groupCategories = categories.filter((category) => category.group === group)
  const known = new Set(groupCategories.map((category) => category.categoryId))
  const buckets: BudgetBucket[] = groupCategories.map((category) => ({
    categoryId: category.categoryId,
    name: category.name,
    description: category.description,
    group,
    lines: [],
    budget: 0,
    spent: 0,
    hst: 0
  }))

  const loose: BudgetLineRecord[] = []
  for (const line of lines) {
    if (line.group !== group) continue
    const bucket = line.categoryId && known.has(line.categoryId)
      ? buckets.find((candidate) => candidate.categoryId === line.categoryId)
      : undefined
    if (bucket) bucket.lines.push(line)
    else loose.push(line)
  }

  const withTotals = (bucket: BudgetBucket): BudgetBucket => ({
    ...bucket,
    budget: sumLines(bucket.lines, (line) => line.budget),
    spent: sumLines(bucket.lines, (line) => line.spent),
    hst: sumLines(bucket.lines, (line) => line.hst)
  })

  const result = buckets.map(withTotals)
  if (loose.length > 0) {
    result.push(
      withTotals({ categoryId: null, name: 'Uncategorised', group, lines: loose, budget: 0, spent: 0, hst: 0 })
    )
  }
  return result
}

function parseImport(text: string): { rows: ImportRow[]; error?: string } {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '')
  if (lines.length === 0) return { rows: [], error: 'Nothing to import yet.' }

  const first = parseCsvLine(lines[0]).map((cell) => cell.trim().toLowerCase())
  const hasHeader = first.includes('name')
  const columns = hasHeader ? first : IMPORT_COLUMNS
  const body = hasHeader ? lines.slice(1) : lines

  const rows: ImportRow[] = []
  const problems: string[] = []

  body.forEach((raw, index) => {
    const cells = parseCsvLine(raw)
    const label = `Row ${index + (hasHeader ? 2 : 1)}`
    const pick = (column: string) => {
      const at = columns.indexOf(column)
      return at >= 0 ? (cells[at] ?? '').trim() : ''
    }
    const numeric = (column: string) => {
      const value = pick(column)
      return value === '' ? 0 : Number(value.replace(/[$,\s]/g, ''))
    }

    const group = normalizeGroup(pick('group'))
    const name = pick('name')
    const budget = numeric('budget')
    const spent = numeric('spent')
    const hst = numeric('hst')

    if (!group) {
      problems.push(`${label}: group must be land, soft or hard`)
      return
    }
    if (!name) {
      problems.push(`${label}: item name is required`)
      return
    }
    if ([budget, spent, hst].some((value) => !Number.isFinite(value) || value < 0)) {
      problems.push(`${label}: budget, spent and hst must be numbers of 0 or more`)
      return
    }
    rows.push({
      group,
      category: pick('category') || undefined,
      code: pick('code') || undefined,
      name,
      budget,
      spent,
      hst
    })
  })

  if (problems.length > 0) {
    const shown = problems.slice(0, 5).join(' · ')
    const extra = problems.length > 5 ? ` (+${problems.length - 5} more)` : ''
    return { rows: [], error: `${shown}${extra}` }
  }
  return { rows }
}

function budgetToCsv(lines: BudgetLineRecord[], categories: BudgetCategoryRecord[]): string {
  const nameOf = new Map(categories.map((category) => [category.categoryId, category.name]))
  const rows = lines
    .slice()
    .sort(compareLines)
    .map((line) =>
      [
        BUDGET_GROUP_LABEL[line.group],
        line.categoryId ? nameOf.get(line.categoryId) ?? '' : '',
        line.code ?? '',
        line.name,
        line.budget,
        line.spent,
        line.hst
      ]
        .map(csvEscape)
        .join(',')
    )
  return [IMPORT_COLUMNS.join(','), ...rows].join('\r\n')
}

function downloadCsv(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/** An amount that becomes an input in place, so figures can be tuned without a modal. */
function InlineAmount({
  value,
  canEdit,
  onSave,
  onError
}: {
  value: number
  canEdit: boolean
  onSave: (next: number) => Promise<void>
  onError: (message: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)

  async function commit() {
    if (saving.current) return
    const next = draft.trim() === '' ? 0 : Number(draft)
    if (!Number.isFinite(next) || next < 0) {
      onError('Amounts must be numbers of 0 or more')
      setEditing(false)
      return
    }
    if (next === value) {
      setEditing(false)
      return
    }
    saving.current = true
    setBusy(true)
    try {
      await onSave(next)
      setEditing(false)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save the amount')
      setEditing(false)
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  if (!canEdit) return <span className="num">{formatMoney(value)}</span>
  if (busy) return <span className="num"><span className="spinner inline-spinner" /></span>

  if (!editing) {
    return (
      <button
        type="button"
        className="num inline-amount"
        title="Click to edit"
        onClick={() => {
          setDraft(value === 0 ? '' : String(value))
          setEditing(true)
        }}
      >
        {formatMoney(value)}
      </button>
    )
  }

  return (
    <input
      className="num inline-amount-input"
      type="number"
      min="0"
      step="0.01"
      value={draft}
      autoFocus
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          void commit()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          setEditing(false)
        }
      }}
    />
  )
}

function BudgetTab({
  siteId,
  lines,
  categories,
  summary,
  isAdmin,
  onChanged
}: {
  siteId: string
  lines: BudgetLineRecord[]
  categories: BudgetCategoryRecord[]
  summary: BudgetSummary
  isAdmin: boolean
  onChanged: () => void
}) {
  const [modal, setModal] = useState<{ line: BudgetLineRecord | null; group: BudgetGroup; categoryId?: string } | null>(null)
  const [managing, setManaging] = useState(false)
  const [importing, setImporting] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<BudgetFilter>('all')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [drag, setDrag] = useState<{ kind: 'line' | 'category'; id: string } | null>(null)
  const [dropKey, setDropKey] = useState<string | null>(null)
  const confirm = useConfirm()

  const needle = query.trim().toLowerCase()
  const filtering = needle !== '' || filter !== 'all'

  const visibleLineIds = useMemo(() => {
    const byId = new Map(categories.map((category) => [category.categoryId, category]))
    const ids = new Set<string>()
    for (const line of lines) {
      if (filter === 'over' && !(line.spent > line.budget)) continue
      if (filter === 'uncategorised' && line.categoryId && byId.has(line.categoryId)) continue
      if (needle) {
        const haystack = [
          line.name,
          line.code ?? '',
          line.categoryId ? byId.get(line.categoryId)?.name ?? '' : ''
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(needle)) continue
      }
      ids.add(line.lineId)
    }
    return ids
  }, [lines, categories, needle, filter])

  const dragLine = drag?.kind === 'line' ? lines.find((line) => line.lineId === drag.id) ?? null : null

  async function remove(line: BudgetLineRecord) {
    const ok = await confirm({
      title: 'Delete cost line',
      message: `Delete the cost line "${line.name}"? Project totals will be recalculated.`,
      confirmLabel: 'Delete line'
    })
    if (!ok) return
    setBusyId(line.lineId)
    setError(null)
    try {
      await api(`/sites/${siteId}/budget/${line.lineId}`, { method: 'DELETE' })
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the cost line')
    } finally {
      setBusyId(null)
    }
  }

  async function run(id: string, fn: () => Promise<unknown>) {
    setBusyId(id)
    setError(null)
    try {
      await fn()
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setBusyId(null)
    }
  }

  async function saveAmount(line: BudgetLineRecord, field: 'budget' | 'spent' | 'hst', next: number) {
    await api(`/sites/${siteId}/budget/${line.lineId}`, { method: 'PATCH', body: { [field]: next } })
    onChanged()
  }

  /** Re-file a cost line and renumber its group in a single round trip. */
  async function moveLine(lineId: string, group: BudgetGroup, targetCategoryId: string | null, beforeLineId: string | null) {
    const moved = lines.find((line) => line.lineId === lineId)
    if (!moved) return
    // A category id already carries its group, so dropping onto a category in
    // another group travels on its own. Dropping into another group's
    // uncategorised bucket is the one case the reorder call cannot express.
    if (!targetCategoryId && moved.group !== group) {
      await api(`/sites/${siteId}/budget/${lineId}`, { method: 'PATCH', body: { group, categoryId: '' } })
    }
    const buckets = buildBuckets(group, lines.filter((line) => line.lineId !== lineId), categories)
    let bucket = buckets.find((candidate) => candidate.categoryId === targetCategoryId)
    if (!bucket) {
      if (targetCategoryId !== null) return
      bucket = { categoryId: null, name: 'Uncategorised', group, lines: [], budget: 0, spent: 0, hst: 0 }
      buckets.push(bucket)
    }
    const at = beforeLineId ? bucket.lines.findIndex((line) => line.lineId === beforeLineId) : -1
    if (at >= 0) bucket.lines.splice(at, 0, moved)
    else bucket.lines.push(moved)

    const items = buckets.flatMap((node) =>
      node.lines.map((line, index) => ({ lineId: line.lineId, order: index, categoryId: node.categoryId ?? '' }))
    )
    await api(`/sites/${siteId}/budget/reorder`, { method: 'POST', body: { items } })
  }

  async function moveCategory(categoryId: string, group: BudgetGroup, beforeId: string | null) {
    const moved = categories.find((category) => category.categoryId === categoryId)
    if (!moved) return
    // Changing group drags the category's cost lines along with it.
    if (moved.group !== group) {
      await api(`/sites/${siteId}/budget/categories/${categoryId}`, { method: 'PATCH', body: { group } })
    }
    const siblings = categories.filter(
      (category) => category.group === group && category.categoryId !== categoryId
    )
    const at = beforeId ? siblings.findIndex((category) => category.categoryId === beforeId) : -1
    if (at >= 0) siblings.splice(at, 0, moved)
    else siblings.push(moved)

    const items = siblings.map((category, index) => ({ categoryId: category.categoryId, order: index }))
    await api(`/sites/${siteId}/budget/categories/reorder`, { method: 'POST', body: { items } })
  }

  function toggle(key: string) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function setAllCollapsed(shouldCollapse: boolean) {
    if (!shouldCollapse) {
      setCollapsed(new Set())
      return
    }
    const keys: string[] = []
    for (const group of BUDGET_GROUP_ORDER) {
      keys.push(`group:${group}`)
      for (const bucket of buildBuckets(group, lines, categories)) keys.push(`cat:${bucketKey(bucket)}`)
    }
    setCollapsed(new Set(keys))
  }

  function resetDrag() {
    setDrag(null)
    setDropKey(null)
  }

  function dropOnLine(target: BudgetLineRecord) {
    const moved = dragLine
    resetDrag()
    if (!moved || moved.lineId === target.lineId) return
    const targetCategoryId =
      target.categoryId && categories.some((category) => category.categoryId === target.categoryId)
        ? target.categoryId
        : null
    void run(`move:${moved.lineId}`, () => moveLine(moved.lineId, target.group, targetCategoryId, target.lineId))
  }

  function dropOnBucket(bucket: BudgetBucket) {
    const moved = dragLine
    const categoryId = drag?.kind === 'category' ? drag.id : null
    resetDrag()
    if (moved) {
      void run(`move:${moved.lineId}`, () => moveLine(moved.lineId, bucket.group, bucket.categoryId, null))
      return
    }
    if (categoryId && bucket.categoryId) {
      void run(`movecat:${categoryId}`, () => moveCategory(categoryId, bucket.group, bucket.categoryId))
    }
  }

  function dropOnGroup(group: BudgetGroup) {
    const moved = dragLine
    const categoryId = drag?.kind === 'category' ? drag.id : null
    resetDrag()
    if (moved) {
      void run(`move:${moved.lineId}`, () => moveLine(moved.lineId, group, null, null))
      return
    }
    if (categoryId) {
      void run(`movecat:${categoryId}`, () => moveCategory(categoryId, group, null))
    }
  }

  const exportCsv = () =>
    downloadCsv(`budget-${new Date().toISOString().slice(0, 10)}.csv`, budgetToCsv(lines, categories))

  const columns = isAdmin ? 6 : 5

  /** Everything folded into the tree, then narrowed to whatever the filter kept. */
  const shownLines = filtering ? lines.filter((line) => visibleLineIds.has(line.lineId)) : lines

  const allCollapsed = useMemo(() => {
    const keys: string[] = []
    for (const group of BUDGET_GROUP_ORDER) {
      keys.push(`group:${group}`)
      for (const bucket of buildBuckets(group, lines, categories)) keys.push(`cat:${bucketKey(bucket)}`)
    }
    return keys.length > 0 && keys.every((key) => collapsed.has(key))
  }, [lines, categories, collapsed])

  return (
    <div className="stack">
      <ErrorNote message={error} />

      <div className="grid grid-4 kpi-grid">
        <div className="kpi">
          <div className="kpi-label">Total budget</div>
          <div className="kpi-value">{formatMoney(summary.budgeted, { compact: true })}</div>
          <div className="kpi-foot">
            {summary.lines} cost line{summary.lines === 1 ? '' : 's'} · excl. HST
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Spent</div>
          <div className="kpi-value">{formatMoney(summary.spent, { compact: true })}</div>
          <Progress percent={summary.percentUsed} />
          <div className="kpi-foot">{summary.percentUsed}% of budget</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">HST paid</div>
          <div className="kpi-value">{formatMoney(summary.hst, { compact: true })}</div>
          <div className="kpi-foot">{formatMoney(summary.paid, { compact: true })} paid in total</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Remaining</div>
          <div className="kpi-value" style={summary.remaining < 0 ? { color: 'var(--red)' } : undefined}>
            {formatMoney(summary.remaining, { compact: true })}
          </div>
          <div className="kpi-foot">
            {summary.remaining < 0 ? 'Over budget' : 'Budget still to be spent'}
          </div>
        </div>
      </div>

      {lines.length === 0 && categories.length === 0 ? (
        <Card>
          <Empty title="No budget yet">
            {isAdmin
              ? 'Add land, soft cost and hard cost lines — or import a spreadsheet — to start tracking spend against this project.'
              : 'The administrator has not set a budget for this project yet.'}
          </Empty>
          {isAdmin ? (
            <div className="row" style={{ justifyContent: 'center', paddingBottom: 20, gap: 10 }}>
              <Button variant="ghost" onClick={() => setModal({ line: null, group: 'hard' })}>
                <IconPlus size={16} />
                Add cost line
              </Button>
              <Button variant="ghost" onClick={() => setImporting(true)}>
                <IconUpload size={16} />
                Import CSV
              </Button>
            </div>
          ) : null}
        </Card>
      ) : (
        <Card>
          <div className="budget-toolbar">
            <label className="budget-search">
              <IconSearch size={16} />
              <input
                value={query}
                placeholder="Search items, codes or categories"
                onChange={(event) => setQuery(event.target.value)}
              />
              {query ? (
                <button
                  type="button"
                  className="budget-search-clear"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  <IconX size={14} />
                </button>
              ) : null}
            </label>

            <div className="budget-chips">
              {BUDGET_FILTERS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`chip${filter === option.value ? ' on' : ''}`}
                  aria-pressed={filter === option.value}
                  onClick={() => setFilter(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="budget-actions">
              <Button variant="ghost" size="sm" onClick={() => setAllCollapsed(!allCollapsed)}>
                <IconChevronDown size={14} />
                {allCollapsed ? 'Expand all' : 'Collapse all'}
              </Button>
              <Button variant="ghost" size="sm" onClick={exportCsv}>
                <IconDownload size={14} />
                Export
              </Button>
              {isAdmin ? (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setImporting(true)}>
                    <IconUpload size={14} />
                    Import
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setManaging(true)}>
                    <IconLayers size={14} />
                    Categories
                  </Button>
                  <Button size="sm" onClick={() => setModal({ line: null, group: 'hard' })}>
                    <IconPlus size={14} />
                    Add cost line
                  </Button>
                </>
              ) : null}
            </div>
          </div>

          {filtering ? (
            <div className="budget-note small muted">
              Showing {shownLines.length} of {lines.length} cost line{lines.length === 1 ? '' : 's'}
              {filter === 'over' ? ' over budget' : ''}
              {filter === 'uncategorised' ? ' with no category' : ''}
            </div>
          ) : null}

          <div className="table-wrap">
            <table className="table budget-table">
              <thead>
                <tr>
                  <th>Category / item</th>
                  <th className="num">Budget</th>
                  <th className="num">Spent</th>
                  <th className="num">HST</th>
                  <th className="num">Remaining</th>
                  {isAdmin ? <th /> : null}
                </tr>
              </thead>

              {BUDGET_GROUP_ORDER.map((group) => {
                const buckets = buildBuckets(group, shownLines, categories).filter(
                  (bucket) => !filtering || bucket.lines.length > 0
                )
                if (buckets.length === 0) return null

                const groupBudget = round2(buckets.reduce((total, bucket) => total + bucket.budget, 0))
                const groupSpent = round2(buckets.reduce((total, bucket) => total + bucket.spent, 0))
                const groupHst = round2(buckets.reduce((total, bucket) => total + bucket.hst, 0))
                const groupRemaining = round2(groupBudget - groupSpent)
                const groupKey = `group:${group}`
                const groupCollapsed = collapsed.has(groupKey)

                return (
                  <tbody
                    key={group}
                    onDragOver={
                      isAdmin
                        ? (event) => {
                            event.preventDefault()
                            if (dropKey !== groupKey) setDropKey(groupKey)
                          }
                        : undefined
                    }
                    onDrop={
                      isAdmin
                        ? (event) => {
                            event.preventDefault()
                            dropOnGroup(group)
                          }
                        : undefined
                    }
                  >
                    <tr className={`group-row${dropKey === groupKey ? ' drop-target' : ''}`}>
                      <td colSpan={columns}>
                        <span className="tree-row">
                          <button
                            type="button"
                            className="tree-toggle"
                            aria-expanded={!groupCollapsed}
                            aria-label={groupCollapsed ? 'Expand group' : 'Collapse group'}
                            onClick={() => toggle(groupKey)}
                          >
                            {groupCollapsed ? <IconChevronRight size={16} /> : <IconChevronDown size={16} />}
                          </button>
                          <span className="group-name">{BUDGET_GROUP_LABEL[group]}</span>
                          <span className="group-meta">
                            {buckets.length} categor{buckets.length === 1 ? 'y' : 'ies'} ·{' '}
                            {buckets.reduce((total, bucket) => total + bucket.lines.length, 0)} items
                          </span>
                        </span>
                      </td>
                    </tr>

                    {groupCollapsed
                      ? null
                      : buckets.map((bucket) => {
                          const key = bucketKey(bucket)
                          const catKey = `cat:${key}`
                          const catCollapsed = collapsed.has(catKey)
                          const remaining = round2(bucket.budget - bucket.spent)
                          return (
                            <Fragment key={key}>
                              <tr
                                className={`category-row${dropKey === catKey ? ' drop-target' : ''}`}
                                onDragOver={
                                  isAdmin
                                    ? (event) => {
                                        event.preventDefault()
                                        event.stopPropagation()
                                        if (dropKey !== catKey) setDropKey(catKey)
                                      }
                                    : undefined
                                }
                                onDrop={
                                  isAdmin
                                    ? (event) => {
                                        event.preventDefault()
                                        event.stopPropagation()
                                        dropOnBucket(bucket)
                                      }
                                    : undefined
                                }
                              >
                                <td>
                                  <span className="tree-row indent-1">
                                    {isAdmin && bucket.categoryId ? (
                                      <span
                                        className="drag-handle"
                                        draggable
                                        title="Drag to reorder, or onto another group to move it"
                                        onDragStart={() => setDrag({ kind: 'category', id: bucket.categoryId! })}
                                        onDragEnd={resetDrag}
                                      >
                                        <IconGrip size={14} />
                                      </span>
                                    ) : (
                                      <span className="drag-spacer" />
                                    )}
                                    <button
                                      type="button"
                                      className="tree-toggle"
                                      aria-expanded={!catCollapsed}
                                      aria-label={catCollapsed ? 'Expand category' : 'Collapse category'}
                                      onClick={() => toggle(catKey)}
                                    >
                                      {catCollapsed ? <IconChevronRight size={15} /> : <IconChevronDown size={15} />}
                                    </button>
                                    <span className="category-name">{bucket.name}</span>
                                    <span className="small muted">
                                      {bucket.lines.length} item{bucket.lines.length === 1 ? '' : 's'}
                                    </span>
                                    {bucket.description ? (
                                      <span className="small muted">· {bucket.description}</span>
                                    ) : null}
                                    {busyId === `movecat:${bucket.categoryId}` ? (
                                      <span className="spinner inline-spinner" />
                                    ) : null}
                                  </span>
                                </td>
                                <td className="num">{formatMoney(bucket.budget)}</td>
                                <td className="num">{formatMoney(bucket.spent)}</td>
                                <td className="num">{formatMoney(bucket.hst)}</td>
                                <td className={`num${remaining < 0 ? ' money-over' : ''}`}>
                                  {formatMoney(remaining)}
                                </td>
                                {isAdmin ? (
                                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      title="Add a cost line to this category"
                                      aria-label={`Add a cost line to ${bucket.name}`}
                                      onClick={() =>
                                        setModal({ line: null, group, categoryId: bucket.categoryId ?? undefined })
                                      }
                                    >
                                      <IconPlus size={14} />
                                    </Button>
                                  </td>
                                ) : null}
                              </tr>

                              {catCollapsed
                                ? null
                                : bucket.lines.map((line) => {
                                    const lineRemaining = round2(line.budget - line.spent)
                                    const lineKey = `line:${line.lineId}`
                                    return (
                                      <tr
                                        key={line.lineId}
                                        className={`line-row${dropKey === lineKey ? ' drop-target' : ''}`}
                                        onDragOver={
                                          isAdmin
                                            ? (event) => {
                                                event.preventDefault()
                                                event.stopPropagation()
                                                if (dropKey !== lineKey) setDropKey(lineKey)
                                              }
                                            : undefined
                                        }
                                        onDrop={
                                          isAdmin
                                            ? (event) => {
                                                event.preventDefault()
                                                event.stopPropagation()
                                                dropOnLine(line)
                                              }
                                            : undefined
                                        }
                                      >
                                        <td>
                                          <span className="tree-row indent-2">
                                            {isAdmin ? (
                                              <span
                                                className="drag-handle"
                                                draggable
                                                title="Drag to reorder, or onto a category to re-file it"
                                                onDragStart={() => setDrag({ kind: 'line', id: line.lineId })}
                                                onDragEnd={resetDrag}
                                              >
                                                <IconGrip size={14} />
                                              </span>
                                            ) : (
                                              <span className="drag-spacer" />
                                            )}
                                            <span className="line-name">{line.name}</span>
                                            {line.code ? <span className="small muted mono">{line.code}</span> : null}
                                            {busyId === `move:${line.lineId}` ? (
                                              <span className="spinner inline-spinner" />
                                            ) : null}
                                          </span>
                                        </td>
                                        <td className="num">
                                          <InlineAmount
                                            value={line.budget}
                                            canEdit={isAdmin}
                                            onSave={(next) => saveAmount(line, 'budget', next)}
                                            onError={setError}
                                          />
                                        </td>
                                        <td className="num">
                                          <InlineAmount
                                            value={line.spent}
                                            canEdit={isAdmin}
                                            onSave={(next) => saveAmount(line, 'spent', next)}
                                            onError={setError}
                                          />
                                        </td>
                                        <td className="num">
                                          <InlineAmount
                                            value={line.hst}
                                            canEdit={isAdmin}
                                            onSave={(next) => saveAmount(line, 'hst', next)}
                                            onError={setError}
                                          />
                                        </td>
                                        <td className={`num${lineRemaining < 0 ? ' money-over' : ''}`}>
                                          {formatMoney(lineRemaining)}
                                        </td>
                                        {isAdmin ? (
                                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                            <CardMenu
                                              items={[
                                                {
                                                  label: 'Edit line',
                                                  icon: <IconEdit size={14} />,
                                                  onClick: () =>
                                                    setModal({ line, group, categoryId: line.categoryId })
                                                },
                                                {
                                                  label: 'Delete line',
                                                  icon: <IconTrash size={14} />,
                                                  danger: true,
                                                  onClick: () => void remove(line)
                                                }
                                              ]}
                                            />
                                          </td>
                                        ) : null}
                                      </tr>
                                    )
                                  })}
                            </Fragment>
                          )
                        })}

                    <tr className="subtotal">
                      <td>
                        Subtotal — {BUDGET_GROUP_LABEL[group]}
                        {filtering ? ' (filtered)' : ''}
                      </td>
                      <td className="num">{formatMoney(groupBudget)}</td>
                      <td className="num">{formatMoney(groupSpent)}</td>
                      <td className="num">{formatMoney(groupHst)}</td>
                      <td className={`num${groupRemaining < 0 ? ' money-over' : ''}`}>
                        {formatMoney(groupRemaining)}
                      </td>
                      {isAdmin ? <td /> : null}
                    </tr>
                  </tbody>
                )
              })}

              <tfoot>
                <tr className="grand-total">
                  <td>Total</td>
                  <td className="num">{formatMoney(summary.budgeted)}</td>
                  <td className="num">{formatMoney(summary.spent)}</td>
                  <td className="num">{formatMoney(summary.hst)}</td>
                  <td className={`num${summary.remaining < 0 ? ' money-over' : ''}`}>
                    {formatMoney(summary.remaining)}
                  </td>
                  {isAdmin ? <td /> : null}
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      {modal ? (
        <BudgetLineFormModal
          siteId={siteId}
          line={modal.line}
          defaultGroup={modal.group}
          defaultCategoryId={modal.categoryId}
          categories={categories}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null)
            onChanged()
          }}
        />
      ) : null}

      {managing ? (
        <BudgetCategoryModal
          siteId={siteId}
          categories={categories}
          lines={lines}
          onClose={() => setManaging(false)}
          onChanged={onChanged}
        />
      ) : null}

      {importing ? (
        <BudgetImportModal
          siteId={siteId}
          onClose={() => setImporting(false)}
          onImported={onChanged}
        />
      ) : null}
    </div>
  )
}

function BudgetLineFormModal({
  siteId,
  line,
  defaultGroup,
  defaultCategoryId,
  categories,
  onClose,
  onSaved
}: {
  siteId: string
  line: BudgetLineRecord | null
  defaultGroup: BudgetGroup
  defaultCategoryId?: string
  categories: BudgetCategoryRecord[]
  onClose: () => void
  onSaved: () => void
}) {
  const [group, setGroup] = useState<BudgetGroup>(line?.group ?? defaultGroup)
  const [categoryId, setCategoryId] = useState(line?.categoryId ?? defaultCategoryId ?? '')
  const [code, setCode] = useState(line?.code ?? '')
  const [name, setName] = useState(line?.name ?? '')
  const [budget, setBudget] = useState(line ? String(line.budget) : '')
  const [spent, setSpent] = useState(line ? String(line.spent) : '')
  const [hst, setHst] = useState(line ? String(line.hst) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const options = categories.filter((category) => category.group === group)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('Give the cost line a name')
      return
    }
    setBusy(true)
    setError(null)
    const body: Record<string, unknown> = {
      group,
      categoryId: options.some((category) => category.categoryId === categoryId) ? categoryId : '',
      code: code.trim() || undefined,
      name: name.trim(),
      budget: budget === '' ? 0 : Number(budget),
      spent: spent === '' ? 0 : Number(spent),
      hst: hst === '' ? 0 : Number(hst)
    }
    // An edit keeps its place; a new line is appended inside its group.
    if (line) body.order = line.order
    try {
      if (line) await api(`/sites/${siteId}/budget/${line.lineId}`, { method: 'PATCH', body })
      else await api(`/sites/${siteId}/budget`, { method: 'POST', body })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the cost line')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={line ? 'Edit cost line' : 'New cost line'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button form="budget-form" type="submit" loading={busy}>
            Save line
          </Button>
        </>
      }
    >
      <form id="budget-form" onSubmit={submit}>
        {error ? <div className="alert alert-error" style={{ marginBottom: 14 }}>{error}</div> : null}
        <div className="grid grid-2">
          <Field label="Cost group">
            <select
              className="select"
              value={group}
              onChange={(e) => {
                const next = e.target.value as BudgetGroup
                setGroup(next)
                if (!categories.some((c) => c.group === next && c.categoryId === categoryId)) setCategoryId('')
              }}
            >
              {BUDGET_GROUPS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Category" hint={options.length === 0 ? 'Add categories under "Categories"' : 'Optional'}>
            <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Uncategorised</option>
              {options.map((category) => (
                <option key={category.categoryId} value={category.categoryId}>
                  {category.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-2">
          <Field label="Item">
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Framing"
              autoFocus
            />
          </Field>
          <Field label="Cost code" hint="Optional, e.g. H.06 10 00">
            <input className="input" value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-3">
          <Field label="Budget" hint="Excl. HST">
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </Field>
          <Field label="Spent" hint="Excl. HST">
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={spent}
              onChange={(e) => setSpent(e.target.value)}
            />
          </Field>
          <Field label="HST paid">
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={hst}
              onChange={(e) => setHst(e.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  )
}

/** Per-project category list: create, rename, describe and delete. */
function BudgetCategoryModal({
  siteId,
  categories,
  lines,
  onClose,
  onChanged
}: {
  siteId: string
  categories: BudgetCategoryRecord[]
  lines: BudgetLineRecord[]
  onClose: () => void
  onChanged: () => void
}) {
  const [group, setGroup] = useState<BudgetGroup>('hard')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [editing, setEditing] = useState<{ categoryId: string; name: string; description: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const confirm = useConfirm()

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const line of lines) {
      if (line.categoryId) map.set(line.categoryId, (map.get(line.categoryId) ?? 0) + 1)
    }
    return map
  }, [lines])

  async function create(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('Give the category a name')
      return
    }
    setBusy('new')
    setError(null)
    try {
      await api(`/sites/${siteId}/budget/categories`, {
        method: 'POST',
        body: { group, name: name.trim(), description: description.trim() || undefined }
      })
      setName('')
      setDescription('')
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the category')
    } finally {
      setBusy(null)
    }
  }

  async function save(categoryId: string) {
    if (!editing) return
    if (!editing.name.trim()) {
      setError('Give the category a name')
      return
    }
    setBusy(categoryId)
    setError(null)
    try {
      await api(`/sites/${siteId}/budget/categories/${categoryId}`, {
        method: 'PATCH',
        body: { name: editing.name.trim(), description: editing.description.trim() }
      })
      setEditing(null)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the category')
    } finally {
      setBusy(null)
    }
  }

  async function remove(category: BudgetCategoryRecord) {
    const used = counts.get(category.categoryId) ?? 0
    const ok = await confirm({
      title: 'Delete category',
      message:
        used > 0
          ? `"${category.name}" still holds ${used} cost line${used === 1 ? '' : 's'}. Deleting it leaves those lines uncategorised — nothing is deleted.`
          : `Delete the category "${category.name}"?`,
      confirmLabel: 'Delete category'
    })
    if (!ok) return
    setBusy(category.categoryId)
    setError(null)
    try {
      const suffix = used > 0 ? '?reassign=none' : ''
      await api(`/sites/${siteId}/budget/categories/${category.categoryId}${suffix}`, { method: 'DELETE' })
      if (editing?.categoryId === category.categoryId) setEditing(null)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the category')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal
      title="Budget categories"
      wide
      onClose={onClose}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Done
        </Button>
      }
    >
      <ErrorNote message={error} />

      <p className="small muted" style={{ marginBottom: 16 }}>
        Categories sit between a cost group and its cost lines, and belong to this project only.
      </p>

      <form className="category-create" onSubmit={create}>
        <div className="grid grid-3">
          <Field label="Cost group">
            <select className="select" value={group} onChange={(e) => setGroup(e.target.value as BudgetGroup)}>
              {BUDGET_GROUPS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Category name">
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Permits & fees"
            />
          </Field>
          <Field label="Description" hint="Optional">
            <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 20 }}>
          <Button type="submit" loading={busy === 'new'}>
            <IconPlus size={15} />
            Add category
          </Button>
        </div>
      </form>

      <div className="category-list">
        {categories.length === 0 ? (
          <Empty title="No categories yet">Add one above to start grouping cost lines.</Empty>
        ) : (
          BUDGET_GROUP_ORDER.map((groupName) => {
            const rows = categories.filter((category) => category.group === groupName)
            if (rows.length === 0) return null
            return (
              <div key={groupName} className="category-group">
                <div className="category-group-title">{BUDGET_GROUP_LABEL[groupName]}</div>
                {rows.map((category) => {
                  const used = counts.get(category.categoryId) ?? 0
                  const draft = editing?.categoryId === category.categoryId ? editing : null
                  return (
                    <div key={category.categoryId} className="category-item">
                      {draft ? (
                        <>
                          <input
                            className="input"
                            value={draft.name}
                            autoFocus
                            onChange={(e) => setEditing({ ...draft, name: e.target.value })}
                          />
                          <input
                            className="input"
                            value={draft.description}
                            placeholder="Description (optional)"
                            onChange={(e) => setEditing({ ...draft, description: e.target.value })}
                          />
                          <div className="row">
                            <Button
                              size="sm"
                              type="button"
                              loading={busy === category.categoryId}
                              onClick={() => void save(category.categoryId)}
                            >
                              Save
                            </Button>
                            <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(null)}>
                              Cancel
                            </Button>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="category-item-text">
                            <div className="category-item-name">{category.name}</div>
                            <div className="small muted">
                              {used} cost line{used === 1 ? '' : 's'}
                              {category.description ? ` · ${category.description}` : ''}
                            </div>
                          </div>
                          <div className="row">
                            <Button
                              size="sm"
                              variant="ghost"
                              type="button"
                              onClick={() =>
                                setEditing({
                                  categoryId: category.categoryId,
                                  name: category.name,
                                  description: category.description ?? ''
                                })
                              }
                            >
                              <IconEdit size={14} />
                              Rename
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              type="button"
                              loading={busy === category.categoryId}
                              onClick={() => void remove(category)}
                            >
                              <IconTrash size={14} />
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })
        )}
      </div>
    </Modal>
  )
}

/** Paste or upload a spreadsheet, then let the server validate the whole sheet. */
function BudgetImportModal({
  siteId,
  onClose,
  onImported
}: {
  siteId: string
  onClose: () => void
  onImported: () => void
}) {
  const [text, setText] = useState('')
  const [mode, setMode] = useState<'append' | 'replace'>('append')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const confirm = useConfirm()

  const parsed = useMemo(() => parseImport(text), [text])

  async function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setText(await file.text())
    setError(null)
    setDone(null)
  }

  function downloadTemplate() {
    const sample = [
      IMPORT_COLUMNS.join(','),
      'Hard costs,Structure,,Framing,120000,0,0',
      'Soft costs,Permits & fees,A.01,Building permit,9500,4200,546'
    ].join('\r\n')
    downloadCsv('budget-template.csv', sample)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const { rows, error: parseError } = parseImport(text)
    if (parseError) {
      setError(parseError)
      return
    }
    if (rows.length === 0) {
      setError('Paste or upload some rows first')
      return
    }
    if (mode === 'replace') {
      const ok = await confirm({
        title: 'Replace the budget',
        message: 'Replace mode deletes every existing cost line and category on this project before importing. Continue?',
        confirmLabel: 'Replace budget'
      })
      if (!ok) return
    }
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const res = await api<{ linesCreated: number; categoriesCreated: number }>(
        `/sites/${siteId}/budget/import`,
        { method: 'POST', body: { rows, mode } }
      )
      setDone(
        `Imported ${res.linesCreated} cost line${res.linesCreated === 1 ? '' : 's'} and created ${res.categoriesCreated} categor${res.categoriesCreated === 1 ? 'y' : 'ies'}.`
      )
      onImported()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import the budget')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Import budget"
      wide
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={downloadTemplate} disabled={busy}>
            <IconDownload size={15} />
            Template
          </Button>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button form="budget-import-form" type="submit" loading={busy} disabled={parsed.rows.length === 0}>
            Import {parsed.rows.length > 0 ? `${parsed.rows.length} row${parsed.rows.length === 1 ? '' : 's'}` : ''}
          </Button>
        </>
      }
    >
      <form id="budget-import-form" onSubmit={submit}>
        <ErrorNote message={error} />
        {done ? <div className="alert alert-info" style={{ marginBottom: 14 }}>{done}</div> : null}

        <p className="small muted" style={{ marginBottom: 14 }}>
          Columns: <span className="mono">group, category, code, name, budget, spent, hst</span>. Group is
          <em> Land</em>, <em>Soft costs</em> or <em>Hard costs</em>. Categories are created automatically when
          they do not exist yet.
        </p>

        <Field label="Spreadsheet file" hint="CSV or tab separated. The header row is optional.">
          <input className="input" type="file" accept=".csv,.tsv,.txt,text/csv" onChange={pickFile} />
        </Field>

        <Field label="Or paste rows">
          <textarea
            className="textarea"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setError(null)
              setDone(null)
            }}
            placeholder={'Hard costs,Structure,,Framing,120000,0,0'}
          />
        </Field>

        {text.trim() ? (
          <div className={`budget-import-preview${parsed.error ? ' is-error' : ''}`}>
            {parsed.error
              ? parsed.error
              : `${parsed.rows.length} row${parsed.rows.length === 1 ? '' : 's'} parsed and ready to import.`}
          </div>
        ) : null}

        <div className="mode-row">
          <label className={`mode-option${mode === 'append' ? ' on' : ''}`}>
            <input type="radio" name="budget-import-mode" checked={mode === 'append'} onChange={() => setMode('append')} />
            <span>
              <strong>Append</strong>
              <span className="small muted">Keep what is already there and add the new rows.</span>
            </span>
          </label>
          <label className={`mode-option${mode === 'replace' ? ' on' : ''}`}>
            <input type="radio" name="budget-import-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
            <span>
              <strong>Replace</strong>
              <span className="small muted">Clear every cost line and category first.</span>
            </span>
          </label>
        </div>
      </form>
    </Modal>
  )
}

/* --------------------------------- files --------------------------------- */

/** Signed thumbnail URLs are fetched in small batches to avoid flooding the API. */
const THUMB_CONCURRENCY = 4

/** Sentinel for the "show everything" filter. */
const ALL_FILES = 'all'

function FolderFormModal({
  siteId,
  folder,
  onClose,
  onSaved
}: {
  siteId: string
  folder?: AssetFolderRecord
  onClose: () => void
  onSaved: (folder: AssetFolderRecord) => void
}) {
  const [name, setName] = useState(folder?.name ?? '')
  const [description, setDescription] = useState(folder?.description ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('Give the folder a name')
      return
    }
    setBusy(true)
    setError(null)
    const body = { name: name.trim(), description: description.trim() || undefined }
    try {
      if (folder) {
        await api(`/sites/${siteId}/folders/${folder.folderId}`, { method: 'PATCH', body })
        onSaved({ ...folder, name: body.name, description: body.description, updatedAt: new Date().toISOString() })
      } else {
        const res = await api<{ folder: AssetFolderRecord }>(`/sites/${siteId}/folders`, { method: 'POST', body })
        onSaved(res.folder)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the folder')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={folder ? 'Edit folder' : 'New folder'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button form="folder-form" type="submit" loading={busy}>
            {folder ? 'Save folder' : 'Create folder'}
          </Button>
        </>
      }
    >
      <form id="folder-form" onSubmit={submit}>
        {error ? <div className="alert alert-error" style={{ marginBottom: 14 }}>{error}</div> : null}
        <Field label="Folder name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Construction, Materials, Finance"
            autoFocus
          />
        </Field>
        <Field label="Description" hint="Optional. Helps the team know what belongs here.">
          <textarea
            className="textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Daily site photos and progress reports"
          />
        </Field>
      </form>
    </Modal>
  )
}

type FileSort = 'newest' | 'oldest' | 'name' | 'size'

/** Photos and documents are shown apart so drawings and PDFs never hide behind pictures. */
type FileKind = 'all' | 'image' | 'document'

const FILE_KIND_LABEL: Record<FileKind, string> = {
  all: 'All files',
  image: 'Photos',
  document: 'Documents'
}

/** The API caps a file at 20 tags, each up to 40 characters. */
const MAX_FILE_TAGS = 20
const MAX_TAG_LENGTH = 40

/**
 * Add tags to a file's existing set, mirroring the server's cleaning rules:
 * collapse whitespace, drop blanks, keep case-insensitive uniqueness and stay
 * inside the per-file tag count so a bulk save is never rejected.
 */
function mergeTags(existing: string[], add: string[]): string[] {
  const next = [...existing]
  for (const raw of add) {
    const tag = raw.trim().replace(/\s+/g, ' ')
    if (!tag || tag.length > MAX_TAG_LENGTH) continue
    if (next.some((t) => t.toLowerCase() === tag.toLowerCase())) continue
    if (next.length >= MAX_FILE_TAGS) break
    next.push(tag)
  }
  return next
}

/**
 * Free-form tag editor for a single file. Tags already on the file show as
 * removable chips; typing suggests tags already used elsewhere on the project
 * so the vocabulary stays consistent without forcing a fixed list.
 */
function TagEditorModal({
  siteId,
  asset,
  suggestions,
  onClose,
  onSaved
}: {
  siteId: string
  asset: AssetRecord
  suggestions: string[]
  onClose: () => void
  onSaved: (tags: string[]) => void
}) {
  const [tags, setTags] = useState<string[]>(asset.tags ?? [])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const typed = draft.trim().toLowerCase()
  const options = suggestions.filter(
    (tag) =>
      !tags.some((t) => t.toLowerCase() === tag.toLowerCase()) &&
      (typed === '' || tag.toLowerCase().includes(typed))
  )

  function add(raw: string) {
    const tag = raw.trim().replace(/\s+/g, ' ')
    if (!tag) return
    setTags((prev) =>
      prev.some((t) => t.toLowerCase() === tag.toLowerCase()) ? prev : [...prev, tag]
    )
    setDraft('')
  }

  function remove(tag: string) {
    setTags((prev) => prev.filter((t) => t !== tag))
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      add(draft)
    } else if (event.key === 'Backspace' && !draft && tags.length) {
      remove(tags[tags.length - 1])
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    // Whatever is still in the box gets saved too, so the last tag isn't lost.
    const next = draft.trim() ? [...tags, draft.trim()] : tags
    try {
      const res = await api<{ tags: string[] }>(`/sites/${siteId}/assets/${asset.assetId}`, {
        method: 'PATCH',
        body: { tags: next }
      })
      onSaved(res.tags)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save tags')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Tags"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button form="tag-form" type="submit" loading={busy}>
            Save tags
          </Button>
        </>
      }
    >
      <form id="tag-form" onSubmit={submit}>
        {error ? <div className="alert alert-error" style={{ marginBottom: 14 }}>{error}</div> : null}
        <p className="small muted" style={{ marginTop: 0 }}>
          {asset.name}
        </p>
        <Field label="Tags" hint="Press Enter or comma to add. Tags help the whole team find this file.">
          <div className="tag-editor">
            {tags.map((tag) => (
              <span className="chip on" key={tag}>
                {tag}
                <button
                  type="button"
                  className="chip-x"
                  onClick={() => remove(tag)}
                  aria-label={`Remove ${tag}`}
                >
                  <IconX size={12} />
                </button>
              </span>
            ))}
            <input
              className="tag-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={tags.length ? 'Add another…' : 'e.g. survey, permit'}
              autoFocus
            />
          </div>
        </Field>
        {options.length > 0 ? (
          <div className="tag-suggest">
            <div className="small muted" style={{ marginBottom: 6 }}>Used on this project</div>
            <div className="tag-bar">
              {options.slice(0, 12).map((tag) => (
                <button key={tag} type="button" className="chip" onClick={() => add(tag)}>
                  {tag}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </form>
    </Modal>
  )
}

/**
 * Tag many files at once. Collects a list of tags to *add* — every selected
 * file keeps the tags it already has and gains the new ones.
 */
function BulkTagModal({
  count,
  suggestions,
  onClose,
  onApply
}: {
  count: number
  suggestions: string[]
  onClose: () => void
  onApply: (tags: string[]) => Promise<void>
}) {
  const [tags, setTags] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const typed = draft.trim().toLowerCase()
  const options = suggestions.filter(
    (tag) =>
      !tags.some((t) => t.toLowerCase() === tag.toLowerCase()) &&
      (typed === '' || tag.toLowerCase().includes(typed))
  )

  function add(raw: string) {
    const tag = raw.trim().replace(/\s+/g, ' ')
    if (!tag) return
    setTags((prev) => (prev.some((t) => t.toLowerCase() === tag.toLowerCase()) ? prev : [...prev, tag]))
    setDraft('')
  }

  function remove(tag: string) {
    setTags((prev) => prev.filter((t) => t !== tag))
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      add(draft)
    } else if (event.key === 'Backspace' && !draft && tags.length) {
      remove(tags[tags.length - 1])
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const next = draft.trim() ? [...tags, draft.trim()] : tags
    if (next.length === 0) {
      setError('Add at least one tag before saving.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onApply(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not tag the files')
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`Tag ${count} file${count === 1 ? '' : 's'}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button form="bulk-tag-form" type="submit" loading={busy}>
            Add tags
          </Button>
        </>
      }
    >
      <form id="bulk-tag-form" onSubmit={submit}>
        {error ? <div className="alert alert-error" style={{ marginBottom: 14 }}>{error}</div> : null}
        <p className="small muted" style={{ marginTop: 0 }}>
          These tags are added to all {count} selected file{count === 1 ? '' : 's'}. Each file keeps its
          existing tags.
        </p>
        <Field label="Tags to add" hint="Press Enter or comma to add.">
          <div className="tag-editor">
            {tags.map((tag) => (
              <span className="chip on" key={tag}>
                {tag}
                <button
                  type="button"
                  className="chip-x"
                  onClick={() => remove(tag)}
                  aria-label={`Remove ${tag}`}
                >
                  <IconX size={12} />
                </button>
              </span>
            ))}
            <input
              className="tag-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={tags.length ? 'Add another…' : 'e.g. survey, permit'}
              autoFocus
            />
          </div>
        </Field>
        {options.length > 0 ? (
          <div className="tag-suggest">
            <div className="small muted" style={{ marginBottom: 6 }}>Used on this project</div>
            <div className="tag-bar">
              {options.slice(0, 12).map((tag) => (
                <button key={tag} type="button" className="chip" onClick={() => add(tag)}>
                  {tag}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </form>
    </Modal>
  )
}

function FilesTab({
  siteId,
  canWrite,
  canDownload,
  isAdmin,
  focusAssetId
}: {
  siteId: string
  canWrite: boolean
  canDownload: boolean
  isAdmin: boolean
  focusAssetId?: string
}) {
  const { data, setData, error, loading, reload } = useApi<{ assets: AssetRecord[] }>(
    `/sites/${siteId}/assets`
  )
  const { data: folderData, reload: reloadFolders } = useApi<{ folders: AssetFolderRecord[] }>(
    `/sites/${siteId}/folders`
  )
  // What the agent understood about each file, shown as an evidence badge on its card.
  const { data: intelData } = useApi<{ documents: DocumentIntelligenceRecord[] }>(
    `/sites/${siteId}/intelligence`
  )
  const intelByAsset = useMemo(
    () => new Map((intelData?.documents ?? []).map((doc) => [doc.assetId, doc])),
    [intelData]
  )
  const { user } = useAuth()
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<string>(ALL_FILES)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [editingFolder, setEditingFolder] = useState<AssetFolderRecord | null>(null)
  const [needle, setNeedle] = useState('')
  const [sort, setSort] = useState<FileSort>('newest')
  const [kind, setKind] = useState<FileKind>('all')
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [tagging, setTagging] = useState<AssetRecord | null>(null)
  // Multi-select: pick several files to tag or delete them together.
  const [selectMode, setSelectMode] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [bulkTagging, setBulkTagging] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [focusedAssetId, setFocusedAssetId] = useState<string | null>(null)
  const confirm = useConfirm()
  const toast = useToast()

  // Thumbnails need a signed URL each. Requesting them all at once saturates the
  // browser's connection pool and stalls every other call, so they are fetched by
  // a small worker pool and merged in as they arrive.
  useEffect(() => {
    if (!data) return
    let cancelled = false
    const queue = data.assets.filter((a) => a.type === 'image').map((a) => a.assetId)

    void (async () => {
      const workers = Array.from({ length: THUMB_CONCURRENCY }, async () => {
        while (queue.length) {
          const assetId = queue.shift()
          if (!assetId || cancelled) return
          try {
            const res = await api<{ url: string }>(`/sites/${siteId}/assets/${assetId}/url`)
            if (cancelled) return
            setUrls((prev) => ({ ...prev, [assetId]: res.url }))
          } catch {
            /* a thumbnail that can't be signed is simply not shown */
          }
        }
      })
      await Promise.all(workers)
    })()

    return () => {
      cancelled = true
    }
  }, [data, siteId])

  // Switching folders should not leave files selected that are no longer shown.
  useEffect(() => {
    setPicked(new Set())
    setSelectMode(false)
  }, [selected])

  async function openAsset(asset: AssetRecord) {
    setBusyId(asset.assetId)
    setActionError(null)
    try {
      const res = await api<{ url: string }>(`/sites/${siteId}/assets/${asset.assetId}/url`)
      window.open(res.url, '_blank', 'noopener')
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not open the file')
    } finally {
      setBusyId(null)
    }
  }

  async function downloadAsset(asset: AssetRecord) {
    const downloadWindow = window.open('about:blank', '_blank')
    if (!downloadWindow) {
      setActionError('Your browser blocked the download window. Allow pop-ups for this site and try again.')
      return
    }
    downloadWindow.opener = null
    setBusyId(asset.assetId)
    setActionError(null)
    try {
      const res = await api<{ url: string }>(
        `/sites/${siteId}/assets/${asset.assetId}/url?download=true`
      )
      downloadWindow.location.href = res.url
    } catch (err) {
      downloadWindow.close()
      setActionError(err instanceof Error ? err.message : 'Could not download the file')
    } finally {
      setBusyId(null)
    }
  }

  async function removeAsset(asset: AssetRecord) {
    const ok = await confirm({
      title: 'Delete file',
      message: `Delete "${asset.name}"? This cannot be undone.`,
      confirmLabel: 'Delete file'
    })
    if (!ok) return
    setBusyId(asset.assetId)
    setActionError(null)
    try {
      await api(`/sites/${siteId}/assets/${asset.assetId}`, { method: 'DELETE' })
      await reload()
      toast.success(`"${asset.name}" was deleted.`)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete the file')
    } finally {
      setBusyId(null)
    }
  }

  async function removeFolder(folder: AssetFolderRecord) {
    const ok = await confirm({
      title: 'Delete folder',
      message: `Delete the folder "${folder.name}"? Files inside it move to the project root — no files are deleted.`,
      confirmLabel: 'Delete folder'
    })
    if (!ok) return
    setBusyId(folder.folderId)
    setActionError(null)
    try {
      await api(`/sites/${siteId}/folders/${folder.folderId}`, { method: 'DELETE' })
      setSelected(ALL_FILES)
      setKind('all')
      await Promise.all([reload(), reloadFolders()])
      toast.success(`Folder "${folder.name}" was deleted.`)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete the folder')
    } finally {
      setBusyId(null)
    }
  }

  function togglePick(assetId: string) {
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(assetId)) next.delete(assetId)
      else next.add(assetId)
      return next
    })
  }

  function exitSelect() {
    setSelectMode(false)
    setPicked(new Set())
  }

  /** Delete every selected file in one go, reporting any that refused. */
  async function bulkRemove() {
    const ids = [...picked]
    if (ids.length === 0) return
    const ok = await confirm({
      title: `Delete ${ids.length} file${ids.length === 1 ? '' : 's'}`,
      message: `${ids.length} file${ids.length === 1 ? '' : 's'} will be removed from this project permanently. This cannot be undone.`,
      confirmLabel: 'Delete files'
    })
    if (!ok) return
    setBulkBusy(true)
    setActionError(null)
    const results = await Promise.allSettled(
      ids.map((assetId) => api(`/sites/${siteId}/assets/${assetId}`, { method: 'DELETE' }))
    )
    const failed = results.filter((r) => r.status === 'rejected').length
    exitSelect()
    setBulkBusy(false)
    await reload()
    if (failed) setActionError(`${failed} of ${ids.length} files could not be deleted.`)
    else toast.success(`${ids.length} file${ids.length === 1 ? '' : 's'} deleted.`)
  }

  /** Add the given tags to every selected file, keeping the tags each already has. */
  async function applyBulkTags(tagsToAdd: string[]) {
    const ids = [...picked]
    const byId = new Map(assets.map((a) => [a.assetId, a]))
    const results = await Promise.allSettled(
      ids.map((assetId) => {
        const next = mergeTags(byId.get(assetId)?.tags ?? [], tagsToAdd)
        return api(`/sites/${siteId}/assets/${assetId}`, { method: 'PATCH', body: { tags: next } })
      })
    )
    const failed = results.filter((r) => r.status === 'rejected').length
    setBulkTagging(false)
    exitSelect()
    await reload()
    if (failed) setActionError(`${failed} of ${ids.length} files could not be tagged.`)
  }

  const assets = data?.assets ?? []
  const folders = folderData?.folders ?? []
  const countIn = (folderId: string) => assets.filter((a) => a.folderId === folderId).length
  const imageShortcutFolder = folders.find(
    (folder) => folder.name.trim().toLowerCase() === 'images' && countIn(folder.folderId) === 0
  )
  const visibleFolders = folders.filter((folder) => folder.folderId !== imageShortcutFolder?.folderId)
  const imageCount = assets.filter((asset) => asset.type === 'image').length
  // A folder that vanished (deleted elsewhere) silently falls back to the full list.
  const activeFolder = folders.find((f) => f.folderId === selected) ?? null
  const inFolder = activeFolder ? assets.filter((a) => a.folderId === activeFolder.folderId) : assets
  const imageShortcutCount = inFolder.filter((asset) => asset.type === 'image').length
  const folderName = (folderId?: string) =>
    folderId ? folders.find((f) => f.folderId === folderId)?.name : undefined

  useEffect(() => {
    if (!focusAssetId || !data) return
    const asset = data.assets.find((item) => item.assetId === focusAssetId)
    if (!asset) return
    setSelected(asset.folderId ?? ALL_FILES)
    setKind(asset.type)
    setNeedle('')
    setTagFilter(null)
    setPicked(new Set())
    setSelectMode(false)
  }, [data, focusAssetId])

  const canTag = (asset: AssetRecord) => isAdmin || asset.uploadedBy === user?.userId
  // Every tag in use on the project, so the filter bar and the editor agree.
  const allTags = [...new Set(assets.flatMap((a) => a.tags ?? []))].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  )

  const kindCounts: Record<FileKind, number> = {
    all: inFolder.length,
    image: inFolder.filter((a) => a.type === 'image').length,
    document: inFolder.filter((a) => a.type === 'document').length
  }

  const needleLc = needle.trim().toLowerCase()
  const filtering = needleLc !== '' || tagFilter !== null || kind !== 'all'
  const matches = inFolder.filter((asset) => {
    if (kind !== 'all' && asset.type !== kind) return false
    if (tagFilter && !(asset.tags ?? []).some((t) => t.toLowerCase() === tagFilter.toLowerCase())) {
      return false
    }
    if (!needleLc) return true
    return (
      asset.name.toLowerCase().includes(needleLc) ||
      (asset.tags ?? []).some((t) => t.toLowerCase().includes(needleLc))
    )
  })
  const visible = [...matches].sort((a, b) => {
    switch (sort) {
      case 'oldest':
        return a.uploadedAt.localeCompare(b.uploadedAt)
      case 'name':
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      case 'size':
        return (b.size ?? 0) - (a.size ?? 0)
      default:
        return b.uploadedAt.localeCompare(a.uploadedAt)
    }
  })

  useEffect(() => {
    if (!focusAssetId || !visible.some((asset) => asset.assetId === focusAssetId)) return
    setFocusedAssetId(focusAssetId)
    const scrollTimer = window.setTimeout(
      () => document.getElementById(`asset-${focusAssetId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
      50
    )
    const clearTimer = window.setTimeout(() => setFocusedAssetId(null), 3000)
    return () => {
      window.clearTimeout(scrollTimer)
      window.clearTimeout(clearTimer)
    }
  }, [focusAssetId, selected, kind, data])

  const photos = visible.filter((a) => a.type === 'image')
  const documents = visible.filter((a) => a.type === 'document')

  // Only files the user is allowed to tag or delete can be selected.
  const selectableVisible = visible.filter((a) => canTag(a))
  const allPicked = selectableVisible.length > 0 && selectableVisible.every((a) => picked.has(a.assetId))

  function renderFileCard(asset: AssetRecord) {
    const selectable = canTag(asset)
    const isPicked = picked.has(asset.assetId)
    const selecting = selectMode && selectable
    const cardClass = [
      'file-card',
      'is-clickable',
      selecting && isPicked ? 'picked' : '',
      selectMode && !selectable ? 'unselectable' : ''
    ]
      .filter(Boolean)
      .join(' ')

    function activate() {
      if (selectMode) {
        if (selectable) togglePick(asset.assetId)
        return
      }
      void openAsset(asset)
    }

    return (
      <div
        id={`asset-${asset.assetId}`}
        className={`${cardClass}${focusedAssetId === asset.assetId ? ' focused' : ''}`}
        key={asset.assetId}
        role={selecting ? 'checkbox' : 'button'}
        aria-checked={selecting ? isPicked : undefined}
        tabIndex={0}
        aria-label={
          selecting ? `${isPicked ? 'Deselect' : 'Select'} ${asset.name}` : `Open ${asset.name}`
        }
        aria-busy={!selectMode && busyId === asset.assetId}
        onClick={activate}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            activate()
          }
        }}
      >
        {selecting ? (
          <span className="file-select" aria-hidden="true">
            {isPicked ? <IconCheck size={13} /> : null}
          </span>
        ) : null}
        {!selectMode ? (
          <CardMenu
            items={[
              { label: 'Open', icon: <IconDownload size={14} />, onClick: () => void openAsset(asset) },
              ...(canDownload
                ? [
                    {
                      label: 'Download',
                      icon: <IconDownload size={14} />,
                      onClick: () => void downloadAsset(asset)
                    }
                  ]
                : []),
              ...(selectable
                ? [
                    { label: 'Tag', icon: <IconTag size={14} />, onClick: () => setTagging(asset) },
                    {
                      label: 'Delete',
                      icon: <IconTrash size={14} />,
                      danger: true,
                      onClick: () => void removeAsset(asset)
                    }
                  ]
                : [])
            ]}
          />
        ) : null}
        <div className="file-thumb">
          {asset.type === 'image' && urls[asset.assetId] ? (
            <img src={urls[asset.assetId]} alt={asset.name} />
          ) : asset.type === 'image' ? (
            <IconImage size={26} />
          ) : (
            <IconFile size={26} />
          )}
        </div>
        <div className="file-meta">
          <div className="file-name" title={asset.name}>
            {asset.name}
          </div>
          <div className="small muted" style={{ marginTop: 3 }}>
            {humanBytes(asset.size)} · {relativeTime(asset.uploadedAt)}
          </div>
          <div className="small muted" style={{ marginTop: 2 }}>
            {asset.uploadedByName}
          </div>
          {!activeFolder && folderName(asset.folderId) ? (
            <div className="file-folder">
              <IconFolder size={12} />
              {folderName(asset.folderId)}
            </div>
          ) : null}
          {asset.tags?.length ? (
            <div className="file-tags">
              {asset.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`chip${tagFilter === tag ? ' on' : ''}`}
                  aria-pressed={tagFilter === tag}
                  title={`Show files tagged "${tag}"`}
                  onClick={(event) => {
                    event.stopPropagation()
                    setTagFilter(tagFilter === tag ? null : tag)
                  }}
                >
                  {tag}
                </button>
              ))}
            </div>
          ) : null}
          {(() => {
            const intel = intelByAsset.get(asset.assetId)
            if (!intel) return null
            return (
              <div className="file-evidence">
                {intel.verificationStatus ? (
                  <Badge tone={VERIFICATION_TONE[intel.verificationStatus]}>
                    {VERIFICATION_LABEL[intel.verificationStatus]}
                  </Badge>
                ) : null}
                {(intel.evidenceClasses ?? []).map((cls) => (
                  <span className="chip on" key={cls}>
                    {EVIDENCE_LABEL[cls]}
                  </span>
                ))}
                {intel.docType ? (
                  <div className="small muted" style={{ marginTop: 2 }}>
                    {intel.docType}
                  </div>
                ) : null}
              </div>
            )
          })()}
        </div>
      </div>
    )
  }

  return (
    <div className="stack">
      <ErrorNote message={error ?? actionError} />

      <div className="folder-bar">
        <button
          type="button"
          className={`folder-chip${!activeFolder && kind === 'all' ? ' active' : ''}`}
          aria-pressed={!activeFolder && kind === 'all'}
          onClick={() => {
            setSelected(ALL_FILES)
            setKind('all')
          }}
        >
          <IconFolder size={15} />
          All files
          <span className="folder-count">{assets.length}</span>
        </button>
        <div className="folder-chip-wrap">
          <button
            type="button"
            className={`folder-chip${!activeFolder && kind === 'image' ? ' active' : ''}`}
            aria-pressed={!activeFolder && kind === 'image'}
            onClick={() => {
              setSelected(ALL_FILES)
              setKind('image')
            }}
            aria-label={`Show all images, ${imageShortcutCount} files`}
          >
            <IconImage size={15} />
            Images
            <span className="folder-count">{imageShortcutCount}</span>
          </button>
          {imageShortcutFolder && isAdmin ? (
            <CardMenu
              label="Manage Images folder"
              items={[
                {
                  label: 'Edit folder',
                  icon: <IconEdit size={14} />,
                  onClick: () => setEditingFolder(imageShortcutFolder)
                },
                {
                  label: 'Delete folder',
                  icon: <IconTrash size={14} />,
                  danger: true,
                  onClick: () => void removeFolder(imageShortcutFolder)
                }
              ]}
            />
          ) : null}
        </div>
        {visibleFolders.map((folder) => (
          <button
            key={folder.folderId}
            type="button"
            className={`folder-chip${activeFolder?.folderId === folder.folderId ? ' active' : ''}`}
            aria-pressed={activeFolder?.folderId === folder.folderId}
            onClick={() => {
              setSelected(folder.folderId)
              setKind('all')
            }}
            title={folder.description || folder.name}
          >
            <IconFolder size={15} />
            {folder.name}
            <span className="folder-count">{countIn(folder.folderId)}</span>
          </button>
        ))}
        {isAdmin ? (
          <button className="folder-chip folder-chip-add" onClick={() => setCreatingFolder(true)}>
            <IconPlus size={15} />
            New folder
          </button>
        ) : null}
      </div>

      {canWrite ? (
        <Card>
          <CardHeader
            title={activeFolder ? `Upload to ${activeFolder.name}` : 'Upload files'}
            sub={
              activeFolder
                ? activeFolder.description || 'Photos and documents added here stay in this folder'
                : 'Files without a folder land in the project root'
            }
          />
          <div className="card-body">
            <Uploader
              siteId={siteId}
              folderId={activeFolder?.folderId}
              onUploaded={() => void reload()}
            />
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title={activeFolder ? activeFolder.name : 'Project files'}
          sub={
            filtering
              ? `${visible.length} of ${inFolder.length} shown`
              : `${visible.length} item${visible.length === 1 ? '' : 's'}` +
                (activeFolder ? ` · ${assets.length} in project` : '')
          }
          action={
            activeFolder && isAdmin ? (
              <CardMenu
                items={[
                  {
                    label: 'Edit folder',
                    icon: <IconEdit size={14} />,
                    onClick: () => setEditingFolder(activeFolder)
                  },
                  {
                    label: 'Delete folder',
                    icon: <IconTrash size={14} />,
                    danger: true,
                    onClick: () => void removeFolder(activeFolder)
                  }
                ]}
              />
            ) : undefined
          }
        />
        <div className="card-body">
          {loading && !data ? (
            <Loading />
          ) : inFolder.length === 0 && !filtering ? (
            <Empty title={activeFolder ? 'This folder is empty' : 'No files yet'}>
              {canWrite
                ? activeFolder
                  ? 'Drop photos or documents above to add them here.'
                  : 'Drop site photos or documents above to get started.'
                : 'Nothing has been uploaded yet.'}
            </Empty>
          ) : (
            <>
              <div className="file-toolbar">
                <div className="search-form-field">
                  <IconSearch size={16} className="search-form-icon" />
                  <input
                    className="input search-form-input"
                    placeholder="Search files by name or tag"
                    value={needle}
                    onChange={(event) => setNeedle(event.target.value)}
                    aria-label="Search files"
                  />
                </div>
                <select
                  className="input file-sort"
                  value={sort}
                  onChange={(event) => setSort(event.target.value as FileSort)}
                  aria-label="Sort files"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="name">Name A–Z</option>
                  <option value="size">Largest first</option>
                </select>
                {visible.some((a) => canTag(a)) ? (
                  <Button variant="ghost" size="sm" onClick={() => setSelectMode(true)}>
                    <IconCheck size={16} />
                    Select
                  </Button>
                ) : null}
              </div>

              {selectMode ? (
                <div className="file-select-bar">
                  <span className="file-select-count">{picked.size} selected</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={selectableVisible.length === 0}
                    onClick={() =>
                      setPicked(
                        allPicked ? new Set() : new Set(selectableVisible.map((a) => a.assetId))
                      )
                    }
                  >
                    {allPicked ? 'Clear all' : 'Select all'}
                  </button>
                  <span className="file-select-spacer" />
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={picked.size === 0}
                    onClick={() => setBulkTagging(true)}
                  >
                    <IconTag size={16} />
                    Tag
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    loading={bulkBusy}
                    disabled={picked.size === 0}
                    onClick={() => void bulkRemove()}
                  >
                    <IconTrash size={16} />
                    Delete
                  </Button>
                  <Button variant="ghost" size="sm" onClick={exitSelect}>
                    Done
                  </Button>
                </div>
              ) : null}

              {/* Documents and photos are kept apart so a drawing never hides behind a photo. */}
              <div className="file-kind-bar">
                {(['all', 'image', 'document'] as FileKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`chip${kind === k ? ' on' : ''}`}
                    aria-pressed={kind === k}
                    onClick={() => setKind(k)}
                  >
                    {FILE_KIND_LABEL[k]}
                    <span className="muted" style={{ marginLeft: 6 }}>
                      {kindCounts[k]}
                    </span>
                  </button>
                ))}
              </div>

              {allTags.length > 0 ? (
                <div className="tag-bar">
                  <button
                    type="button"
                    className={`chip${tagFilter === null ? ' on' : ''}`}
                    aria-pressed={tagFilter === null}
                    onClick={() => setTagFilter(null)}
                  >
                    All tags
                  </button>
                  {allTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`chip${tagFilter === tag ? ' on' : ''}`}
                      aria-pressed={tagFilter === tag}
                      onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              ) : null}

              {visible.length === 0 ? (
                <Empty title="No files match these filters">
                  Try a different word, or clear the tag filter.
                </Empty>
              ) : kind === 'all' ? (
                <>
                  {photos.length > 0 ? (
                    <section className="file-section">
                      <h3 className="file-section-title">
                        <IconImage size={15} /> Photos
                        <span className="muted" style={{ marginLeft: 6 }}>
                          {photos.length}
                        </span>
                      </h3>
                      <div className="file-grid">{photos.map(renderFileCard)}</div>
                    </section>
                  ) : null}
                  {documents.length > 0 ? (
                    <section className="file-section">
                      <h3 className="file-section-title">
                        <IconFile size={15} /> Documents
                        <span className="muted" style={{ marginLeft: 6 }}>
                          {documents.length}
                        </span>
                      </h3>
                      <div className="file-grid">{documents.map(renderFileCard)}</div>
                    </section>
                  ) : null}
                </>
              ) : (
                <div className="file-grid">{visible.map(renderFileCard)}</div>
              )}
            </>
          )}
        </div>
      </Card>

      {creatingFolder ? (
        <FolderFormModal
          siteId={siteId}
          onClose={() => setCreatingFolder(false)}
          onSaved={(folder) => {
            setCreatingFolder(false)
            setSelected(folder.folderId)
            setKind('all')
            void reloadFolders()
          }}
        />
      ) : null}

      {editingFolder ? (
        <FolderFormModal
          siteId={siteId}
          folder={editingFolder}
          onClose={() => setEditingFolder(null)}
          onSaved={() => {
            setEditingFolder(null)
            void reloadFolders()
          }}
        />
      ) : null}

      {tagging ? (
        <TagEditorModal
          siteId={siteId}
          asset={tagging}
          suggestions={allTags}
          onClose={() => setTagging(null)}
          onSaved={(tags) => {
            const assetId = tagging.assetId
            setData((prev) =>
              prev
                ? { assets: prev.assets.map((a) => (a.assetId === assetId ? { ...a, tags } : a)) }
                : prev
            )
            setTagging(null)
          }}
        />
      ) : null}

      {bulkTagging ? (
        <BulkTagModal
          count={picked.size}
          suggestions={allTags}
          onClose={() => setBulkTagging(false)}
          onApply={applyBulkTags}
        />
      ) : null}
    </div>
  )
}

/* -------------------------------- findings -------------------------------- */

function FindingsTab({ siteId, isAdmin }: { siteId: string; isAdmin: boolean }) {
  const { data, error, loading, reload } = useApi<{ findings: FindingRecord[] }>(`/sites/${siteId}/findings`)
  const { data: intel, error: intelError } = useApi<{
    documents: DocumentIntelligenceRecord[]
    evidenceCovered: EvidenceClass[]
    evidenceMissing: EvidenceClass[]
  }>(`/sites/${siteId}/intelligence`)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  async function setStatus(finding: FindingRecord, status: 'open' | 'resolved') {
    setBusyId(finding.findingId)
    setActionError(null)
    try {
      await api(`/sites/${siteId}/findings/${finding.findingId}`, { method: 'PATCH', body: { status } })
      await reload()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update the finding')
    } finally {
      setBusyId(null)
    }
  }

  const findings = data?.findings ?? []
  const open = findings.filter((f) => f.status !== 'resolved')
  const resolved = findings.filter((f) => f.status === 'resolved')
  const covered = intel?.evidenceCovered ?? []
  const missing = intel?.evidenceMissing ?? []

  function row(finding: FindingRecord) {
    const done = finding.status === 'resolved'
    return (
      <div className={`finding${done ? ' resolved' : ''}`} key={finding.findingId}>
        <div className="finding-head">
          <Badge tone={done ? 'gray' : FINDING_SEVERITY_TONE[finding.severity]}>
            {finding.severity.toUpperCase()}
          </Badge>
          <span className="finding-kind">{FINDING_KIND_LABEL[finding.kind]}</span>
          <span className="small muted" style={{ marginLeft: 'auto' }}>
            {relativeTime(finding.createdAt)}
          </span>
        </div>
        <div className="finding-title">
          {done ? <IconCheck size={15} /> : <IconAlert size={15} />}
          {finding.title}
        </div>
        {finding.detail ? <p className="finding-detail">{finding.detail}</p> : null}
        {finding.relatedAssets?.length ? (
          <div className="small muted">Related: {finding.relatedAssets.join(', ')}</div>
        ) : null}
        {isAdmin ? (
          <div className="row" style={{ marginTop: 8 }}>
            <Button
              variant="ghost"
              size="sm"
              loading={busyId === finding.findingId}
              onClick={() => void setStatus(finding, done ? 'open' : 'resolved')}
            >
              {done ? 'Reopen' : 'Mark resolved'}
            </Button>
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="stack">
      <ErrorNote message={error ?? intelError ?? actionError} />

      <Card>
        <CardHeader
          title="Evidence on file"
          sub="What the agent has classified from this project's documents, and what the lifecycle still expects"
        />
        <div className="card-body">
          {missing.length === 0 && covered.length === 0 ? (
            <Empty title="No documents analysed yet">
              Evidence classes appear once the agent has processed this project's files.
            </Empty>
          ) : (
            <>
              <div className="coverage-block">
                <div className="small muted">On file</div>
                <div className="evidence-chips">
                  {covered.length === 0 ? (
                    <span className="small muted">Nothing classified yet.</span>
                  ) : (
                    covered.map((cls) => (
                      <span className="chip on" key={cls}>
                        {EVIDENCE_LABEL[cls]}
                      </span>
                    ))
                  )}
                </div>
              </div>
              <div className="coverage-block">
                <div className="small muted">Not yet provided</div>
                <div className="evidence-chips">
                  {missing.map((cls) => (
                    <span className="chip" key={cls}>
                      {EVIDENCE_LABEL[cls]}
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Findings"
          sub={
            open.length === 0
              ? 'No open findings'
              : `${open.length} open${resolved.length ? ` · ${resolved.length} resolved` : ''}`
          }
        />
        <div className="card-body">
          {loading && !data ? (
            <Loading />
          ) : findings.length === 0 ? (
            <Empty title="Nothing flagged">
              {intel?.documents.length === 0
                ? 'Findings are advisory alerts recorded by the weekly review or assistant for issues such as missing records, expiring certificates or conflicting documents. No document analysis is available yet. Evidence gaps do not automatically create a finding; the review must run and record one.'
                : 'Findings are advisory alerts recorded by the weekly review or assistant for issues such as missing records, expiring certificates or conflicting documents. No findings are recorded yet. Evidence gaps shown above do not automatically create a finding; the review must run and record one.'}
            </Empty>
          ) : (
            <div className="finding-list">
              {open.map(row)}
              {resolved.length ? (
                <details className="resolved-block">
                  <summary>{resolved.length} resolved</summary>
                  <div className="finding-list">{resolved.map(row)}</div>
                </details>
              ) : null}
            </div>
          )}
        </div>
      </Card>
    </div>
  )
}

/* ------------------------------- timeline -------------------------------- */

/** Event groups the timeline can be filtered by. */
type TimelineFilter = 'all' | 'project' | 'stages' | 'milestones' | 'files' | 'notes' | 'findings'

const TIMELINE_FILTERS: Array<{ key: TimelineFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'project', label: 'Project' },
  { key: 'stages', label: 'Stages' },
  { key: 'milestones', label: 'Milestones' },
  { key: 'files', label: 'Files' },
  { key: 'notes', label: 'Notes' },
  { key: 'findings', label: 'Findings' }
]

const TIMELINE_FILTER_KINDS: Record<TimelineFilter, TimelineEventKind[]> = {
  all: [],
  project: ['project_created', 'project_start', 'project_target'],
  stages: ['stage_start', 'stage_end'],
  milestones: ['milestone_due', 'milestone_completed'],
  files: ['file_uploaded'],
  notes: ['remark'],
  findings: ['finding']
}

/** Dot colour per event kind, so categories read apart at a glance. */
const TIMELINE_TONE: Record<TimelineEventKind, string> = {
  project_created: 'project',
  project_start: 'project',
  project_target: 'project',
  stage_start: 'stage',
  stage_end: 'stage',
  milestone_due: 'milestone',
  milestone_completed: 'milestone',
  file_uploaded: 'file',
  remark: 'note',
  finding: 'finding'
}

/**
 * The main events of a project in date order. Everything shown is derived from
 * the project's own records, so it updates itself as work happens.
 */
function TimelineTab({ siteId }: { siteId: string }) {
  const { data, error, loading } = useApi<{ events: TimelineEvent[] }>(`/sites/${siteId}/timeline`)
  const [filter, setFilter] = useState<TimelineFilter>('all')

  const events = data?.events ?? []
  const kinds = TIMELINE_FILTER_KINDS[filter]
  const shown = filter === 'all' ? events : events.filter((event) => kinds.includes(event.kind))
  const upcoming = events.filter((event) => event.planned).length

  return (
    <Card>
      <CardHeader
        title="Timeline"
        sub={
          events.length === 0
            ? 'The main events of this project, newest first'
            : `${events.length} event${events.length === 1 ? '' : 's'} · newest first${
                upcoming ? ` · ${upcoming} upcoming` : ''
              }`
        }
      />
      <div className="card-body">
        <ErrorNote message={error} />

        {loading && !data ? (
          <Loading />
        ) : events.length === 0 ? (
          <Empty title="Nothing on the timeline yet">
            Events appear here as the project moves: its start and target dates, stages, milestones,
            uploaded files, notes and findings.
          </Empty>
        ) : (
          <>
            <div className="kpi-picker" style={{ marginBottom: 18 }}>
              {TIMELINE_FILTERS.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  className={`chip${filter === entry.key ? ' on' : ''}`}
                  aria-pressed={filter === entry.key}
                  onClick={() => setFilter(entry.key)}
                >
                  {entry.label}
                </button>
              ))}
            </div>

            {shown.length === 0 ? (
              <Empty title="No events in this category">Nothing has been recorded here yet.</Empty>
            ) : (
              <div className="timeline">
                {shown.map((event, index) => {
                  const day = formatDate(event.at)
                  const startsDay = index === 0 || day !== formatDate(shown[index - 1].at)
                  return (
                    <Fragment key={event.id}>
                      {startsDay ? <div className="timeline-day">{day}</div> : null}
                      <div className="timeline-item">
                        <span className={`timeline-dot ${TIMELINE_TONE[event.kind]}`} />
                        <div className="timeline-body">
                          <div className="timeline-head">
                            <span className="timeline-title">{event.title}</span>
                            {event.planned ? <Badge tone="blue">Planned</Badge> : null}
                            <span className="timeline-when">
                              {formatDateTime(event.at)} · {relativeTime(event.at)}
                            </span>
                          </div>
                          {event.detail ? <p className="timeline-detail">{event.detail}</p> : null}
                        </div>
                      </div>
                    </Fragment>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  )
}

/* -------------------------------- remarks -------------------------------- */

function RemarkItem({
  remark,
  stageName,
  canDelete,
  onRemove
}: {
  remark: RemarkRecord
  stageName?: string
  canDelete: boolean
  onRemove: () => void
}) {
  const [open, setOpen] = useState(false)
  const facts = remark.extracted ?? []
  const evidence = remark.evidenceClasses ?? []
  const actions = remark.recommendedActions ?? []
  const related = remark.relatedDocuments ?? []
  const notes = remark.classificationNotes ?? []
  // A plain human note has none of this; only agent-written remarks expand.
  const hasDetails = Boolean(
    remark.summary ||
      facts.length ||
      remark.relevance ||
      evidence.length ||
      remark.limitations ||
      actions.length ||
      related.length ||
      notes.length ||
      remark.sourceDocument ||
      remark.confidence !== undefined
  )

  return (
    <div className="timeline-item">
      <span className="timeline-dot" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row-between">
          <div className="row" style={{ gap: 8 }}>
            <Avatar name={remark.authorName} />
            <div>
              <div style={{ fontWeight: 600 }}>{remark.authorName}</div>
              <div className="small muted">
                {relativeTime(remark.createdAt)} · {remark.authorRole}
                {stageName ? ` · ${stageName}` : ''}
              </div>
            </div>
          </div>
          {canDelete ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label={remark.authorName ? `Delete ${remark.authorName}'s remark` : 'Delete remark'}
              title="Delete remark"
              onClick={onRemove}
            >
              <IconTrash size={14} />
            </Button>
          ) : null}
        </div>

        <p style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{remark.text}</p>

        {evidence.length || remark.verificationStatus ? (
          <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
            {remark.verificationStatus ? (
              <Badge tone={VERIFICATION_TONE[remark.verificationStatus]}>
                {VERIFICATION_LABEL[remark.verificationStatus]}
              </Badge>
            ) : null}
            {evidence.map((cls) => (
              <span className="chip on" key={cls}>
                {EVIDENCE_LABEL[cls]}
              </span>
            ))}
          </div>
        ) : null}

        {hasDetails ? (
          <>
            <button className="remark-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
              {open ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
              {open ? 'Hide details' : 'View details'}
            </button>

            {open ? (
              <div className="remark-details">
                {remark.summary ? <p style={{ margin: 0 }}>{remark.summary}</p> : null}

                {facts.length ? (
                  <div>
                    <div className="remark-details-label">Extracted information</div>
                    <dl className="fact-list">
                      {facts.map((fact, index) => (
                        <Fragment key={`${fact.label}-${index}`}>
                          <dt>{fact.label}</dt>
                          <dd>
                            {fact.value}
                            {fact.verification ? (
                              <span className={`fact-verification ${fact.verification}`}>
                                {VERIFICATION_LABEL[fact.verification]}
                              </span>
                            ) : null}
                          </dd>
                        </Fragment>
                      ))}
                    </dl>
                  </div>
                ) : null}

                {remark.relevance ? (
                  <div>
                    <div className="remark-details-label">Project relevance</div>
                    <p style={{ margin: 0 }}>{remark.relevance}</p>
                  </div>
                ) : null}

                {remark.limitations ? (
                  <div>
                    <div className="remark-details-label">Limitations</div>
                    <p style={{ margin: 0 }}>{remark.limitations}</p>
                  </div>
                ) : null}

                {actions.length ? (
                  <div>
                    <div className="remark-details-label">Recommended actions</div>
                    <ul className="detail-bullets">
                      {actions.map((action) => (
                        <li key={action}>{action}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {related.length ? (
                  <div>
                    <div className="remark-details-label">Related documents</div>
                    <div className="row wrap" style={{ gap: 6 }}>
                      {related.map((doc) => (
                        <span className="chip" key={doc}>
                          {doc}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}

                {notes.length ? (
                  <div>
                    <div className="remark-details-label">Reviewer notes</div>
                    {notes.map((note) => (
                      <p className="small muted" key={note} style={{ margin: 0 }}>
                        {note}
                      </p>
                    ))}
                  </div>
                ) : null}

                <div className="small muted remark-source">
                  {remark.sourceDocument ? `Source: ${remark.sourceDocument}` : null}
                  {remark.sourceRef ? ` · ${remark.sourceRef}` : null}
                  {remark.confidence !== undefined
                    ? ` · Confidence ${Math.round(remark.confidence * 100)}%`
                    : ''}
                  {remark.processingVersion ? ` · ${remark.processingVersion}` : ''}
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  )
}

function RemarksTab({
  siteId,
  stages,
  canWrite
}: {
  siteId: string
  stages: StageRecord[]
  canWrite: boolean
}) {
  const { data, error, loading, reload } = useApi<{ remarks: RemarkRecord[] }>(`/sites/${siteId}/remarks`)
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [stageId, setStageId] = useState('')
  const [busy, setBusy] = useState(false)
  const [postError, setPostError] = useState<string | null>(null)
  const confirm = useConfirm()
  const toast = useToast()

  async function post(event: FormEvent) {
    event.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    setPostError(null)
    try {
      await api(`/sites/${siteId}/remarks`, {
        method: 'POST',
        body: { text: text.trim(), stageId: stageId || undefined }
      })
      setText('')
      await reload()
      toast.success('Remark posted.')
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Could not post the remark')
    } finally {
      setBusy(false)
    }
  }

  async function remove(remark: RemarkRecord) {
    const ok = await confirm({
      title: 'Delete remark',
      message: `Delete ${remark.authorName ? `${remark.authorName}'s` : 'this'} remark? This cannot be undone.`,
      confirmLabel: 'Delete remark'
    })
    if (!ok) return
    try {
      await api(`/sites/${siteId}/remarks/${remark.remarkId}`, { method: 'DELETE' })
      await reload()
      toast.success('Remark deleted.')
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Could not delete the remark')
    }
  }

  const remarks = data?.remarks ?? []

  return (
    <div className="stack">
      <ErrorNote message={error ?? postError} />

      {canWrite ? (
        <Card>
          <CardHeader title="Add a remark" sub="Notes are visible to everyone with access to this project" />
          <form className="card-body" onSubmit={post}>
            <Field label="Remark">
              <textarea
                className="textarea"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Progress update, issue, inspection note…"
              />
            </Field>
            {stages.length > 0 ? (
              <Field label="Related stage (optional)">
                <select className="select" value={stageId} onChange={(e) => setStageId(e.target.value)}>
                  <option value="">General</option>
                  {stages.map((s) => (
                    <option key={s.stageId} value={s.stageId}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <Button type="submit" loading={busy}>
              Post remark
            </Button>
          </form>
        </Card>
      ) : null}

      <Card>
        <CardHeader title="Activity" sub={`${remarks.length} remark${remarks.length === 1 ? '' : 's'}`} />
        <div className="card-body">
          {loading && !data ? (
            <Loading />
          ) : remarks.length === 0 ? (
            <Empty title="No remarks yet">
              {canWrite ? 'Post the first update for this project.' : 'Nothing has been noted yet.'}
            </Empty>
          ) : (
            <div className="timeline">
              {remarks.map((remark) => (
                <RemarkItem
                  key={remark.remarkId}
                  remark={remark}
                  stageName={stages.find((s) => s.stageId === remark.stageId)?.name}
                  canDelete={user?.role === 'admin' || remark.authorId === user?.userId}
                  onRemove={() => void remove(remark)}
                />
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  )
}
