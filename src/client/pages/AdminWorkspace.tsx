import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { useApi } from '../lib/useApi'
import { isSuperAdminRole, useAuth } from '../lib/auth'
import { PageBody, PageHeader } from '../components/Layout'
import { Badge, Button, Card, CardHeader, ErrorNote, Loading, useToast } from '../components/ui'
import { IconCheck } from '../components/icons'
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

  const currentPlan = current.data?.plan ?? 'pro'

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
          <Card>
            <CardHeader title="This workspace" sub={current.data?.workspace?.name} />
            <div className="row wrap">
              <span className="muted">Current plan</span>
              <Badge tone="blue">{plans.data?.plans.find((p) => p.key === currentPlan)?.name ?? currentPlan}</Badge>
            </div>
          </Card>

          <div className="grid grid-3" style={{ marginTop: 16 }}>
            {(plans.data?.plans ?? []).map((plan) => {
              const isCurrent = plan.key === currentPlan
              return (
                <Card key={plan.key} className={`plan-card${isCurrent ? ' is-current' : ''}`}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <strong>{plan.name}</strong>
                    {isCurrent ? <Badge tone="green">Current</Badge> : null}
                  </div>
                  <p className="small muted" style={{ marginTop: 6 }}>{plan.tagline}</p>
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
            <Card style={{ marginTop: 16 }}>
              <CardHeader
                title="Workspaces"
                sub="Platform-level. Move any customer onto a different phase."
              />
              {workspaces.loading ? (
                <Loading label="Loading workspaces…" />
              ) : (
                <div className="plan-workspaces">
                  {(workspaces.data?.workspaces ?? []).map((workspace) => (
                    <div key={workspace.orgId} className="plan-workspace-row">
                      <div style={{ minWidth: 0 }}>
                        <div className="plan-workspace-name">{workspace.name}</div>
                        <div className="small muted">/{workspace.slug}</div>
                      </div>
                      <div className="row">
                        {(plans.data?.plans ?? []).map((plan) => (
                          <Button
                            key={plan.key}
                            size="sm"
                            variant={(workspace.plan ?? 'pro') === plan.key ? 'primary' : 'ghost'}
                            loading={busy === workspace.orgId}
                            disabled={busy === workspace.orgId || (workspace.plan ?? 'pro') === plan.key}
                            onClick={() => changePlan(workspace.orgId, plan.key)}
                          >
                            {plan.name}
                          </Button>
                        ))}
                      </div>
                    </div>
                  ))}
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
