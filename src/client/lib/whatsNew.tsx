import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from './auth'

/** The kind of change an entry describes; drives the badge colour. */
export type ChangeTag = 'New' | 'Improved' | 'Fixed'

export interface ChangeItem {
  tag: ChangeTag
  /** One user-facing sentence: what changed, in the reader's own words. */
  text: string
}

export interface Release {
  /** Shown beside the date. Newest releases are listed first. */
  version: string
  /** ISO date (yyyy-mm-dd) the release reached the portal. */
  date: string
  title: string
  /** A one-line summary of the release, shown under its title. */
  summary: string
  changes: ChangeItem[]
}

/**
 * The changelog behind the What's new page, newest first.
 *
 * This is written for the people who use the portal, not for developers: it
 * says what is now possible and why it helps, without file names or commits.
 * Add a release at the top whenever a user-visible change ships — the sidebar
 * badge and the page both read from here, so the summary is always current.
 */
export const RELEASES: Release[] = [
  {
    version: '2026.12',
    date: '2026-12-03',
    title: 'Field capture, contractors and municipal forms',
    summary: 'Five new workflows that connect the site, the office and the town.',
    changes: [
      {
        tag: 'New',
        text: 'Field capture — check in at a project from your phone, run a shift timer with lunch and short breaks, and file photos, documents and voice notes straight from site.'
      },
      {
        tag: 'New',
        text: 'Contractor portal — issue a priced scope of work to a trade, then raise a white-label invoice with your logo, HST number and line items.'
      },
      {
        tag: 'New',
        text: 'Municipal forms — keep each project’s facts (owner, roll number and more) in one place and auto-fill the town’s permit PDFs from them.'
      },
      {
        tag: 'New',
        text: 'Project email — every project gets its own address, so a supplier quote or drawing forwarded to it lands in the project’s Email tab.'
      },
      {
        tag: 'New',
        text: 'Project maps now draw live municipal layers — zoning, official plan land use, parks, trails and infrastructure — each with its own on/off switch.'
      }
    ]
  },
  {
    version: '2026.11.2',
    date: '2026-11-25',
    title: 'Live maps and regional rules',
    summary: 'See the portfolio on the ground, and search the rules above the town.',
    changes: [
      {
        tag: 'New',
        text: 'The portfolio map clusters nearby projects and sizes each pin by budget; add an address and the project drops onto the map.'
      },
      {
        tag: 'Improved',
        text: 'Regulations now cover the upper-tier region as well as the town — regional official plans and development charges appear beside local by-laws.'
      }
    ]
  },
  {
    version: '2026.11.1',
    date: '2026-11-22',
    title: 'A faster assistant',
    summary: 'A refreshed Assistant chat.',
    changes: [
      {
        tag: 'Improved',
        text: 'The Assistant got a clearer layout with better sources, tidier handling of long answers and a smoother experience on a phone.'
      }
    ]
  },
  {
    version: '2026.11',
    date: '2026-11-13',
    title: 'Timeline, mobile polish and Google sign-in',
    summary: 'A project timeline, a tidier phone layout and one-tap sign-in.',
    changes: [
      {
        tag: 'New',
        text: 'Every project has a timeline that lays out its stages and milestones in order.'
      },
      {
        tag: 'New',
        text: 'Sign in with your Google account.'
      },
      {
        tag: 'Improved',
        text: 'The portal is easier to use on a phone, with a drawer navigation and responsive layouts.'
      }
    ]
  }
]

/** The newest release, used as the "read" marker so the sidebar badge clears. */
export const LATEST_VERSION = RELEASES[0]?.version ?? ''

/**
 * Which release this person has already read.
 *
 * Reading is a habit, not project data — the same person may open the portal on
 * a laptop and on a phone, and neither should speak for the other — so the
 * marker lives per user and per browser, beside the recency list.
 */
const SEEN_PREFIX = 'cppi.whatsNewSeen.v1'

function seenKey(userId: string): string {
  return `${SEEN_PREFIX}.${userId}`
}

function readSeen(userId: string | undefined): string | null {
  if (!userId) return null
  try {
    return localStorage.getItem(seenKey(userId))
  } catch {
    // Blocked storage must never break the shell.
    return null
  }
}

function writeSeen(userId: string, version: string): void {
  try {
    localStorage.setItem(seenKey(userId), version)
  } catch {
    /* Storage full — the badge is a convenience, not a requirement. */
  }
}

/** How many releases shipped after the one this person last read. */
function countUnseen(seen: string | null): number {
  if (!seen) return RELEASES.length
  const index = RELEASES.findIndex((release) => release.version === seen)
  return index < 0 ? RELEASES.length : index
}

interface WhatsNewValue {
  releases: Release[]
  latest: Release | undefined
  /** Releases shipped since this person last opened the What's new page. */
  unseen: number
  /** Called by the page once it has put the releases on screen. */
  markSeen: () => void
}

const WhatsNewContext = createContext<WhatsNewValue>({
  releases: RELEASES,
  latest: RELEASES[0],
  unseen: 0,
  markSeen: () => {}
})

/**
 * The changelog, shared by the sidebar badge and the page so the count and the
 * list can never disagree. There is nothing to fetch — the releases ship with
 * the app — so this only tracks what this person has already read.
 */
export function WhatsNewProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const userId = user?.userId
  const [seen, setSeen] = useState<string | null>(() => readSeen(userId))

  // The session resolves after the first render, so the marker is read again
  // once the user is known — otherwise every release would start out unread.
  useEffect(() => {
    setSeen(readSeen(userId))
  }, [userId])

  const markSeen = useCallback(() => {
    if (!userId || !LATEST_VERSION) return
    writeSeen(userId, LATEST_VERSION)
    setSeen(LATEST_VERSION)
  }, [userId])

  const unseen = useMemo(() => countUnseen(seen), [seen])

  const value = useMemo<WhatsNewValue>(
    () => ({ releases: RELEASES, latest: RELEASES[0], unseen, markSeen }),
    [unseen, markSeen]
  )

  return <WhatsNewContext.Provider value={value}>{children}</WhatsNewContext.Provider>
}

export function useWhatsNew(): WhatsNewValue {
  return useContext(WhatsNewContext)
}
