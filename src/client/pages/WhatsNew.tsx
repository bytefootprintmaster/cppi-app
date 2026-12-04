import { useEffect } from 'react'
import { PageBody, PageHeader } from '../components/Layout'
import { Badge, Card, CardHeader, Empty, type BadgeTone } from '../components/ui'
import { formatDate } from '../lib/format'
import { useWhatsNew, type ChangeTag } from '../lib/whatsNew'

/** The badge colour each kind of change carries. */
const TAG_TONE: Record<ChangeTag, BadgeTone> = {
  New: 'green',
  Improved: 'blue',
  Fixed: 'amber'
}

/**
 * The user-facing changelog. Each release is a card — newest first — with the
 * changes written for the people who use the portal, not for developers. The
 * page is always reachable from the sidebar, which carries a badge until the
 * newest release has been read.
 */
export function WhatsNewPage() {
  const { releases, markSeen } = useWhatsNew()

  useEffect(() => {
    document.title = "What's new · CPPI"
  }, [])

  // Opening the page is reading it, so the sidebar badge clears here.
  useEffect(() => {
    markSeen()
  }, [markSeen])

  return (
    <>
      <PageHeader title="What's new" subtitle="The latest improvements to the CPPI portal, newest first." />
      <PageBody>
        {releases.length === 0 ? (
          <Card>
            <Empty title="Nothing to show yet">
              New features and improvements will appear here as they ship.
            </Empty>
          </Card>
        ) : (
          <div className="wn-list">
            {releases.map((release, index) => (
              <Card key={release.version}>
                <CardHeader
                  title={release.title}
                  sub={release.summary}
                  action={
                    <div className="row">
                      {index === 0 ? <Badge tone="green">Latest</Badge> : null}
                      <span className="small muted">
                        {formatDate(release.date)} · {release.version}
                      </span>
                    </div>
                  }
                />
                <div className="card-body">
                  <ul className="wn-changes">
                    {release.changes.map((change, changeIndex) => (
                      <li className="wn-change" key={`${release.version}-${changeIndex}`}>
                        <Badge tone={TAG_TONE[change.tag]}>{change.tag}</Badge>
                        <span>{change.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Card>
            ))}
          </div>
        )}
      </PageBody>
    </>
  )
}
