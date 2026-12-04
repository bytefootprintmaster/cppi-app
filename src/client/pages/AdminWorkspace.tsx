import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { useApi } from '../lib/useApi'
import { isSuperAdminRole, useAuth } from '../lib/auth'
import { PageBody, PageHeader } from '../components/Layout'
import { Badge, Card, CardHeader, ErrorNote, Loading, useToast } from '../components/ui'
import { IconBuilding, IconCheck, IconReceipt } from '../components/icons'
import type { PlanKey } from '../../server/types'

interface PlanFeature {
  key: string
  label: string
}

interface PlanView {
  key: PlanKey
  name: string
  tagline: string
  features: PlanFeature[]
}

interface WorkspaceView {
  orgId: string
  name: string
  slug: string
  plan?: PlanKey
  status: string
}

/**
 * The packaging ladder — which phase this workspace is on and what each phase
 * unlocks. A workspace admin sees their own plan read-only; a platform super
 * admin also gets the list of every workspace, so they can move one onto a
 * different phase.
 */
export function AdminWorkspacePage() {
  const { user } = useAuth()
  const superAdmin = isSuperAdminRole(user?.role)
  const toast = useToast()
  const plans = useApi<{ plans: PlanView[] }>('/admin/plans')
  const current = useApi<{ workspace: WorkspaceView | null; plan: PlanKey }>('/admin/workspace')
  const workspaces = useApi<{ workspaces: WorkspaceView[] }>(superAdmin ? '/admin/workspaces' : null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Plan & packaging · CPPI'
  }, [])

  const planList = plans.data?.plans ?? []
  const currentPlan = current.data?.plan ?? 'pro'
  const currentPlanIndex = planList.findIndex((plan) => plan.key === currentPlan)
  const currentPlanView = currentPlanIndex >= 0 ? planList[currentPlanIndex] : undefined
  const currentPhase = currentPlanIndex >= 0 ? currentPlanIndex + 1 : 0

  async function changePlan(orgId: string, plan: PlanKey) {
    setBusy(orgId)
    setError(null)
    try {
      await api(`/admin/workspaces/${orgId}/plan`, { method: 'PATCH', body: { plan } })
      await Promise.all([workspaces.reload(), current.reload()])
      toast.success(`Workspace moved to the ${plan} plan.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the plan')
    } finally {
      setBusy(null)
    }
  }

  return (
    <PageBody>
      <PageHeader title="Plan & packaging" subtitle="The three phases a workspace can be sold in, and what each unlocks." />
      <ErrorNote message={error ?? plans.error ?? current.error} />

      {plans.loading ? (
        <Loading label="Loading the packaging matrix…" />
      ) : (
        <>
          {/* The current phase, pulled out as the page's headline. */}
          <Card className="plan-hero">
            <div className="plan-hero-main">
              <span className="plan-hero-eyebrow">
                <IconReceipt size={15} />
                Current plan
              </span>
              <h2 className="plan-hero-title">{currentPlanView?.name ?? currentPlan}</h2>
              {currentPlanView ? <p className="plan-hero-tagline">{currentPlanView.tagline}</p> : null}
              {current.data?.workspace ? (
                <span className="plan-hero-workspace">
                  <IconBuilding size={15} />
                  {current.data.workspace.name}
                  {current.data.workspace.slug ? (
                    <span className="plan-hero-slug">/{current.data.workspace.slug}</span>
                  ) : null}
                </span>
              ) : null}
            </div>
            {currentPhase > 0 ? (
              <div className="plan-hero-badge" aria-hidden="true">
                <span className="plan-hero-phase-label">Phase</span>
                <span className="plan-hero-phase-num">{currentPhase}</span>
              </div>
            ) : null}
          </Card>

          {/* The ladder: every phase and what it unlocks. */}
          <div className="grid grid-3 plan-grid">
            {planList.map((plan, index) => {
              const isCurrent = plan.key === currentPlan
              return (
                <Card key={plan.key} className={`plan-card${isCurrent ? ' is-current' : ''}`}>
                  <span className="plan-card-accent" aria-hidden="true" />
                  <div className="plan-card-top">
                    <span className="plan-phase-chip">Phase {index + 1}</span>
                    {isCurrent ? <Badge tone="green">Current</Badge> : null}
                  </div>
                  <h3 className="plan-card-name">{plan.name}</h3>
                  <p className="plan-card-tagline">{plan.tagline}</p>
                  <ul className="plan-features">
                    {plan.features.map((feature) => (
                      <li key={feature.key}>
                        <IconCheck size={15} />
                        <span>{feature.label}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )
            })}
          </div>

          {superAdmin ? (
            <Card className="plan-workspaces-card">
              <CardHeader title="Workspaces" sub="Platform-level. Move any customer onto a different phase." />
              {workspaces.loading ? (
                <Loading label="Loading workspaces…" />
              ) : (
                <div className="plan-workspaces">
                  {(workspaces.data?.workspaces ?? []).map((workspace) => {
                    const workspacePlan = workspace.plan ?? 'pro'
                    const rowBusy = busy === workspace.orgId
                    return (
                      <div key={workspace.orgId} className="plan-workspace-row">
                        <div className="plan-workspace-info">
                          <div className="plan-workspace-name">{workspace.name}</div>
                          <div className="small muted">/{workspace.slug}</div>
                        </div>
                        <div className="plan-seg-wrap">
                          {rowBusy ? <span className="spinner spinner-sm" aria-hidden="true" /> : null}
                          <div className="plan-seg" role="group" aria-label={`Plan for ${workspace.name}`}>
                            {planList.map((plan) => {
                              const active = workspacePlan === plan.key
                              return (
                                <button
                                  key={plan.key}
                                  type="button"
                                  className={`plan-seg-btn${active ? ' active' : ''}`}
                                  aria-pressed={active}
                                  disabled={rowBusy || active}
                                  onClick={() => changePlan(workspace.orgId, plan.key)}
                                >
                                  {active ? <IconCheck size={14} /> : null}
                                  {plan.name}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                  {(workspaces.data?.workspaces ?? []).length === 0 ? (
                    <p className="muted small">No workspaces yet.</p>
                  ) : null}
                </div>
              )}
            </Card>
          ) : (
            <p className="muted small" style={{ marginTop: 16 }}>
              To move this workspace onto another plan, contact your provider.
            </p>
          )}
        </>
      )}
    </PageBody>
  )
}
