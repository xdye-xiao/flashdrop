import type { ReactNode } from 'react'

/** 统一的线性图标（24 格栅、圆头描边），避免引入图标库 */
function Svg({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

export const IconDevices = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M8 20h8M12 16v4" />
  </Svg>
)

export const IconMonitor = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <rect x="2.5" y="4.5" width="19" height="12.5" rx="2" />
    <path d="M9 21h6M12 17v4" />
  </Svg>
)

export const IconTransfer = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M4 8h13l-3-3M20 16H7l3 3" />
  </Svg>
)

export const IconSettings = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 7 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3 15a1.6 1.6 0 0 0-1.5-1H1a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 3 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9 3a1.6 1.6 0 0 0 1-1.5V1a2 2 0 1 1 4 0v.1A1.6 1.6 0 0 0 15 3a1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.6 1.6 0 0 0 21 9v.1a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" />
  </Svg>
)

export const IconPhone = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
    <path d="M11 18.5h2" />
  </Svg>
)

export const IconSend = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M4 12l16-8-6 16-2.5-6.5z" />
  </Svg>
)

export const IconDownload = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M12 4v11M7 12l5 5 5-5M5 20h14" />
  </Svg>
)

export const IconUpload = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M12 16V5M7 9l5-5 5 5M5 20h14" />
  </Svg>
)

export const IconClose = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
)

export const IconMinus = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M5 12h14" />
  </Svg>
)

export const IconMax = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <rect x="5" y="5" width="14" height="14" rx="1.5" />
  </Svg>
)

export const IconPlus = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)

export const IconFolder = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M3 7.5A2 2 0 0 1 5 5.5h4l2 2.5h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </Svg>
)

export const IconCopy = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h8" />
  </Svg>
)

export const IconInbox = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M3 13h5l1.5 3h5L16 13h5" />
    <path d="M5.5 5h13l2.5 8v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4z" />
  </Svg>
)

export const IconBolt = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M13 2L4.5 13.5H11l-1 8.5L20 10.5h-6.5z" />
  </Svg>
)

export const IconRefresh = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />
  </Svg>
)

export const IconChart = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </Svg>
)

export const IconChat = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M4 5.5h12.5a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H10l-4.5 3.2V15.5H4a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z" />
    <path d="M7 10.5h9" />
  </Svg>
)

export const IconShield = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M12 3l7 3v5.5c0 4.4-2.9 8.3-7 9.5-4.1-1.2-7-5.1-7-9.5V6z" />
    <path d="M9.2 12.2l2 2 3.6-3.9" />
  </Svg>
)

export const IconLock = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <rect x="4.5" y="10.5" width="15" height="10" rx="2.4" />
    <path d="M8 10.5V7.6a4 4 0 0 1 8 0v2.9" />
  </Svg>
)

export const IconTrash = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M4 7h16M9.5 7V4.8h5V7M6.5 7l1 13h9l1-13" />
  </Svg>
)
