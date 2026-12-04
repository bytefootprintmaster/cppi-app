import type { ReactNode, SVGProps } from 'react'

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  size?: number
}

function makeIcon(children: ReactNode) {
  return function Icon({ size = 18, ...rest }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...rest}
      >
        {children}
      </svg>
    )
  }
}

export const IconDashboard = makeIcon(
  <>
    <rect x="3" y="3" width="7" height="9" rx="2" />
    <rect x="14" y="3" width="7" height="5" rx="2" />
    <rect x="14" y="12" width="7" height="9" rx="2" />
    <rect x="3" y="16" width="7" height="5" rx="2" />
  </>
)

export const IconBuilding = makeIcon(
  <>
    <path d="M4 21h16" />
    <path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" />
    <path d="M10 7h1M13 7h1M10 11h1M13 11h1M10 15h1M13 15h1" />
  </>
)

export const IconUsers = makeIcon(
  <>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <path d="M16 5.2a3.2 3.2 0 0 1 0 6.1" />
    <path d="M17.5 14.4A6.5 6.5 0 0 1 21.5 20" />
  </>
)

export const IconMail = makeIcon(
  <>
    <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
    <path d="m3 7 8.1 5.6a1.6 1.6 0 0 0 1.8 0L21 7" />
  </>
)

export const IconPlus = makeIcon(<path d="M12 5v14M5 12h14" />)
export const IconMinus = makeIcon(<path d="M5 12h14" />)

export const IconUpload = makeIcon(
  <>
    <path d="M12 16V4" />
    <path d="m7 9 5-5 5 5" />
    <path d="M4 17v1.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V17" />
  </>
)

export const IconLogOut = makeIcon(
  <>
    <path d="M14 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3" />
    <path d="M10 8l-4 4 4 4" />
    <path d="M6 12h9" />
  </>
)

export const IconImage = makeIcon(
  <>
    <rect x="3" y="3" width="18" height="18" rx="2.5" />
    <circle cx="8.5" cy="8.5" r="1.6" />
    <path d="m21 15-5-5L5 21" />
  </>
)

export const IconFile = makeIcon(
  <>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
  </>
)

export const IconFolder = makeIcon(
  <>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2.4h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </>
)

export const IconTag = makeIcon(
  <>
    <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" />
    <circle cx="7.5" cy="7.5" r="1.3" />
  </>
)

export const IconEdit = makeIcon(
  <>
    <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17z" />
    <path d="M14.5 6.5l3 3" />
  </>
)

export const IconTrash = makeIcon(
  <>
    <path d="M4 7h16" />
    <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
    <path d="M6 7v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7" />
    <path d="M10 11v6M14 11v6" />
  </>
)

export const IconExternal = makeIcon(
  <>
    <path d="M14 4h6v6" />
    <path d="M20 4 11 13" />
    <path d="M19 14v5a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 19V7.8A1.8 1.8 0 0 1 5.8 6H11" />
  </>
)

/** Three-dot overflow menu (kebab), used for card actions. */
export const IconMore = makeIcon(
  <g fill="currentColor" stroke="none">
    <circle cx="12" cy="5" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="12" cy="19" r="1.6" />
  </g>
)

export const IconCheck = makeIcon(<path d="m5 12.5 4.5 4.5L19 7" />)
export const IconX = makeIcon(<path d="M6 6l12 12M18 6 6 18" />)
export const IconChevronRight = makeIcon(<path d="m9 5 7 7-7 7" />)
export const IconChevronLeft = makeIcon(<path d="m15 5-7 7 7 7" />)
export const IconChevronDown = makeIcon(<path d="m5 9 7 7 7-7" />)

export const IconDownload = makeIcon(
  <>
    <path d="M12 4v12" />
    <path d="m7 11 5 5 5-5" />
    <path d="M4 17v1.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V17" />
  </>
)

/** Six-dot handle used to show a row can be dragged. */
export const IconGrip = makeIcon(
  <g fill="currentColor" stroke="none">
    <circle cx="9" cy="5.5" r="1.4" />
    <circle cx="15" cy="5.5" r="1.4" />
    <circle cx="9" cy="12" r="1.4" />
    <circle cx="15" cy="12" r="1.4" />
    <circle cx="9" cy="18.5" r="1.4" />
    <circle cx="15" cy="18.5" r="1.4" />
  </g>
)

export const IconSettings = makeIcon(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2.5v3M12 18.5v3M4.2 7.2l2.6 1.5M17.2 15.3l2.6 1.5M4.2 16.8l2.6-1.5M17.2 8.7l2.6-1.5" />
  </>
)

export const IconCalendar = makeIcon(
  <>
    <rect x="3" y="5" width="18" height="16" rx="2.5" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </>
)

export const IconLayers = makeIcon(
  <>
    <path d="m12 3 9 5-9 5-9-5 9-5Z" />
    <path d="m3.5 12.5 8.5 4.7 8.5-4.7" />
    <path d="m3.5 16.5 8.5 4.7 8.5-4.7" />
  </>
)

export const IconTarget = makeIcon(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="1" />
  </>
)

export const IconSearch = makeIcon(
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </>
)

/** Scales of justice — the Regulations library. */
export const IconScale = makeIcon(
  <>
    <path d="M12 4.5v15" />
    <path d="M8.5 19.5h7" />
    <path d="M4 7.5h16" />
    <path d="m4 7.5-2.4 5.6a2.4 2.4 0 0 0 4.8 0Z" />
    <path d="m20 7.5 2.4 5.6a2.4 2.4 0 0 1-4.8 0Z" />
  </>
)

export const IconCopy = makeIcon(
  <>
    <rect x="9" y="9" width="12" height="12" rx="2.5" />
    <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
  </>
)

export const IconAlert = makeIcon(
  <>
    <path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    <path d="M12 9v4M12 16.5h.01" />
  </>
)

export const IconMapPin = makeIcon(
  <>
    <path d="M12 21s6.5-5.6 6.5-10.4A6.5 6.5 0 0 0 5.5 10.6C5.5 15.4 12 21 12 21Z" />
    <circle cx="12" cy="10.5" r="2.4" />
  </>
)

export const IconTrend = makeIcon(
  <>
    <path d="m3 16 5.5-5.5 3.5 3.5L21 5" />
    <path d="M15.5 5H21v5.5" />
  </>
)

export const IconClock = makeIcon(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </>
)

export const IconEye = makeIcon(
  <>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="3" />
  </>
)

export const IconEyeOff = makeIcon(
  <>
    <path d="m3 3 18 18" />
    <path d="M10.6 6.1A9.9 9.9 0 0 1 12 6c6 0 9.5 6 9.5 6a17.2 17.2 0 0 1-3.1 3.7" />
    <path d="M6.3 7.9A16.7 16.7 0 0 0 2.5 12s3.5 6 9.5 6a9.7 9.7 0 0 0 4-.9" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </>
)

/** Speech bubble — the Assistant nav item and chat page. */
export const IconChat = makeIcon(
  <>
    <path d="M20 14.5A2.5 2.5 0 0 1 17.5 17H8.5L4.5 20.5V6.5A2.5 2.5 0 0 1 7 4h10.5A2.5 2.5 0 0 1 20 6.5Z" />
    <path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" />
  </>
)

/** Microphone — dictate a message into the composer. */
export const IconMic = makeIcon(
  <>
    <rect x="9" y="2.5" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
    <path d="M12 17.5V21M8.5 21h7" />
  </>
)

/** Hamburger — reveals the navigation drawer on phones. */
export const IconMenu = makeIcon(<path d="M4 7h16M4 12h16M4 17h16" />)

/** Paper plane — send the composed message. */
export const IconSend = makeIcon(
  <>
    <path d="M21.5 2.5 10.5 13" />
    <path d="M21.5 2.5 14.5 21l-4-8-8-4Z" />
  </>
)

/** Sparkle / magic wand — marks the AI-assisted composer and empty state. */
export const IconSparkle = makeIcon(
  <>
    <path d="M12 3.5 13.6 8.4 18.5 10l-4.9 1.6L12 16.5 10.4 11.6 5.5 10l4.9-1.6L12 3.5Z" />
    <path d="M18.5 14.5 19.2 16.2 21 16.9 19.2 17.6 18.5 19.3 17.8 17.6 16 16.9 17.8 16.2 18.5 14.5Z" />
  </>
)

/** Paperclip — attach a file or link. */
export const IconPaperclip = makeIcon(
  <path d="M16.5 7.5 8 16a3.2 3.2 0 1 1-4.5-4.5l7.6-7.6a4.6 4.6 0 0 1 6.5 6.5L9.9 18.1a2.3 2.3 0 1 1-3.2-3.2L13 8.5" />
)

/** Thumbs up — react to an assistant response. */
export const IconThumbUp = makeIcon(
  <>
    <path d="M7 10v9H4.5A1.5 1.5 0 0 1 3 17.5v-5A1.5 1.5 0 0 1 4.5 11H7Z" />
    <path d="M7 11l4.2-6.4a1.8 1.8 0 0 1 3.2 1.4V9h3.6a2 2 0 0 1 2 2.3l-.9 5A2 2 0 0 1 17 18H7" />
  </>
)

/** Thumbs down — react to an assistant response. */
export const IconThumbDown = makeIcon(
  <>
    <path d="M17 14V5h2.5A1.5 1.5 0 0 1 21 6.5v5A1.5 1.5 0 0 1 19.5 13H17Z" />
    <path d="M17 13l-4.2 6.4a1.8 1.8 0 0 1-3.2-1.4V15H6a2 2 0 0 1-2-2.3l.9-5A2 2 0 0 1 7 6h10" />
  </>
)

/** Camera — the site inspector's photo capture button. */
export const IconCamera = makeIcon(
  <>
    <path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.7a2 2 0 0 0 1.7-.95l.6-1A1.5 1.5 0 0 1 10.8 3h2.4a1.5 1.5 0 0 1 1.3.7l.6 1A2 2 0 0 0 16.8 6h1.7A2.5 2.5 0 0 1 21 8.5v9A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5Z" />
    <circle cx="12" cy="13" r="3.6" />
  </>
)

/** Circular arrow — retake a photo, refresh a list. */
export const IconRefresh = makeIcon(
  <>
    <path d="M20 11a8 8 0 0 0-14-4.5L3.5 9" />
    <path d="M4 13a8 8 0 0 0 14 4.5L20.5 15" />
    <path d="M3.5 5v4h4" />
    <path d="M20.5 19v-4h-4" />
  </>
)

/** Arrows out — expand a panel to fill the viewport. */
export const IconExpand = makeIcon(
  <>
    <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9" />
    <path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9" />
    <path d="M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15" />
    <path d="M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
  </>
)

/** Arrows in — collapse an expanded panel back into the page. */
export const IconCollapse = makeIcon(
  <>
    <path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4" />
    <path d="M15 4v3.5A1.5 1.5 0 0 0 16.5 9H20" />
    <path d="M20 15h-3.5a1.5 1.5 0 0 0-1.5 1.5V20" />
    <path d="M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20" />
  </>
)

/** A receipt — a contractor invoice. */
export const IconReceipt = makeIcon(
  <>
    <path d="M5 3.5h14v17l-2.3-1.6-2.3 1.6-2.4-1.6-2.4 1.6L7.3 19 5 20.5Z" />
    <path d="M9 8h6M9 12h6" />
  </>
)

/** A wrench — a trades workspace. */
export const IconWrench = makeIcon(
  <path d="M14.5 6a3.7 3.7 0 0 1 5.1-3.4l-2.6 2.6 1.4 1.4 2.6-2.6A3.7 3.7 0 0 1 17.6 9l-8.4 8.4a2 2 0 0 1-2.9-2.9L9.8 10" />
)

/** An inbox tray — mail filed into a project. */
export const IconInbox = makeIcon(
  <>
    <path d="M3 13h4l1.5 2.5h7L17 13h4" />
    <path d="M5.5 4h13l2.5 9v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5Z" />
  </>
)

/** A clipboard checklist — a scope of work. */
export const IconClipboard = makeIcon(
  <>
    <rect x="5" y="4" width="14" height="17" rx="2.2" />
    <path d="M9 4a1.6 1.6 0 0 1 1.6-1.6h2.8A1.6 1.6 0 0 1 15 4v1.4H9Z" />
    <path d="M9 11h6M9 15h4" />
  </>
)

