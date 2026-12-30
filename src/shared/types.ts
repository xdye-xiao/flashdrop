/** 主进程与渲染进程共享的类型定义 */

export type Platform = 'win32' | 'darwin' | 'linux' | 'mobile' | 'unknown'

/** 局域网中发现的一台设备 */
export interface Peer {
  id: string
  name: string
  ip: string
  port: number
  platform: Platform
  version: string
  /** 最后一次心跳时间戳，用于判断设备是否离线 */
  lastSeen: number
}

export type Direction = 'send' | 'receive'
export type TransferStatus = 'waiting' | 'active' | 'done' | 'failed' | 'canceled'

/** 一条传输记录（一个文件一条） */
export interface TransferItem {
  id: string
  direction: Direction
  peerName: string
  fileName: string
  /** 接收完成后的落盘路径 */
  savedPath?: string
  size: number
  transferred: number
  /** 瞬时速度，字节/秒 */
  speed: number
  status: TransferStatus
  error?: string
  startedAt: number
  endedAt?: number
  source: 'peer' | 'mobile'
  /** 电脑之间是否走了端到端加密（v1.3） */
  encrypted?: boolean
  /** 发送端才有：源文件路径与对端地址，失败重试时要用 */
  filePath?: string
  peerIp?: string
  peerPort?: number
  /** 接收端会话 id，断点续传时复用同一个会话 */
  batchId?: string
}

/* --------------------------- 绑定（配对） --------------------------- */

/**
 * 一台已绑定的手机。token 是长期凭证，只留在主进程里，
 * 下发给界面时会剥掉，避免渲染进程拿得到就能冒充。
 */
export interface PairedDevice {
  id: string
  /** 手机自己上报的名字，例如「iPhone · Safari」 */
  name: string
  /** ios | android | desktop */
  platform: string
  ip: string
  pairedAt: number
  lastSeen: number
  allowUpload: boolean
  allowDownload: boolean
  /** 主进程专用：长期访问凭证 */
  token?: string
}

/** 一台手机请求接入，需要用户在界面上点允许 */
export interface PairRequest {
  id: string
  deviceName: string
  platform: string
  ip: string
  /** 6 位确认码，让用户核对手机上显示的是不是同一串 */
  code: string
}

export interface Settings {
  deviceName: string
  downloadDir: string
  autoAccept: boolean
  allowMobile: boolean
  notify: boolean
  /** HTTP 服务端口（手机通过这个端口访问） */
  port: number
  /** UDP 发现端口 */
  discoveryPort: number
  /** 出站限速，单位 KB/s；0 表示不限速 */
  speedLimit: number
  /** 是否要求手机先配对才能访问（关掉则退回旧的开放模式） */
  requirePairing: boolean
  /** 微信文件目录；留空表示自动探测 %USERPROFILE%\Documents 下的两套结构 */
  wechatDir: string
  /** 是否在资源管理器右键菜单里注册「用闪传发送到手机」 */
  shellMenu: boolean
  /** 电脑之间是否启用端到端加密（X25519 + AES-256-GCM） */
  encryptPeer: boolean
  /** 自定义主题图：用户自己挑的一张图（已压到 1280 宽存进 userData），空表示用内置伞骨面板 */
  themePhotoPath: string
  /**
   * 远程访问地址（可选）：填 Tailscale 的 100.x.y.z 或 MagicDNS 名，也可以填自己的域名。
   * 留空时按局域网地址（192.168.x.x）生成二维码。
   */
  remoteUrl: string
}

/** 本机 Tailscale 探测结果（纯本地检查，不启动任何子进程） */
export interface TailscaleProbe {
  /** 是否检测到 Tailscale 客户端 */
  installed: boolean
  /** Tailscale 是否已启用并分配到 100.x 地址 */
  active: boolean
  /** 本机 Tailscale IPv4，未启用时为空 */
  ip: string
}

/** 对方发来的接收请求，需要在界面上让用户确认 */
export interface IncomingRequest {
  id: string
  fromName: string
  fromIp: string
  files: { name: string; size: number }[]
  totalSize: number
}

/** 电脑端主动分享给手机的文件 */
export interface MobileShare {
  id: string
  name: string
  size: number
  createdAt: number
  /** desktop = 电脑主动发到手机；mobile = 手机传上来的（其他手机可下载） */
  origin: 'desktop' | 'mobile'
  /** 手机上传时是哪台手机传的 */
  from?: string
}

export interface SelfInfo {
  id: string
  name: string
  ip: string
  port: number
  platform: Platform
}

/* ----------------------------- 历史与统计 ----------------------------- */

export interface HistoryEntry {
  id: string
  direction: Direction
  peerName: string
  fileName: string
  size: number
  status: TransferStatus
  startedAt: number
  endedAt: number
  source: 'peer' | 'mobile'
  /** 平均速度，字节/秒 */
  avgSpeed: number
}

export interface FileKindStat {
  kind: string
  count: number
  bytes: number
}

export interface DayStat {
  day: string
  count: number
  bytes: number
}

export interface Stats {
  totalCount: number
  totalBytes: number
  todayCount: number
  todayBytes: number
  sentBytes: number
  receivedBytes: number
  successRate: number
  avgSpeed: number
  byKind: FileKindStat[]
  byDay: DayStat[]
  topFiles: HistoryEntry[]
}

export interface AppState {
  self: SelfInfo
  settings: Settings
  peers: Peer[]
  transfers: TransferItem[]
  shares: MobileShare[]
  /** 已绑定的手机 */
  paired: PairedDevice[]
  stats: Stats
  /** 手机端地址，用于生成二维码（已内嵌一次性配对令牌） */
  mobileUrl: string
  /** 手机端地址的二维码（data URL） */
  qr: string
  /** 配对码有效期截止时间戳，0 表示当前没有有效配对码 */
  pairExpiresAt: number
  /** 6 位数字配对码，扫码失败时可以手输 */
  pairCode: string
  /** 当前正在等待用户授权的手机接入请求 */
  pairRequest: PairRequest | null
}
