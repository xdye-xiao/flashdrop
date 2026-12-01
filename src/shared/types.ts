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
  /** 发送端才有：源文件路径与对端地址，失败重试时要用 */
  filePath?: string
  peerIp?: string
  peerPort?: number
  /** 接收端会话 id，断点续传时复用同一个会话 */
  batchId?: string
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
}

export interface SelfInfo {
  id: string
  name: string
  ip: string
  port: number
  platform: Platform
}

export interface AppState {
  self: SelfInfo
  settings: Settings
  peers: Peer[]
  transfers: TransferItem[]
  shares: MobileShare[]
  /** 手机端地址，用于生成二维码 */
  mobileUrl: string
  /** 手机端地址的二维码（data URL） */
  qr: string
}
