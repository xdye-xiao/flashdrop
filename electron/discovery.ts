import dgram from 'node:dgram'
import fs from 'node:fs'
import os from 'node:os'
import { EventEmitter } from 'node:events'
import type { Peer, Platform, TailscaleProbe } from '../src/shared/types'

/**
 * 局域网自动发现。
 *
 * 原理：所有 FlashDrop 实例都在同一个 UDP 端口上收发广播包。
 *  - probe：每 2.5 秒朝广播地址喊一声「我在这儿，我叫什么、TCP 端口多少」
 *  - here ：收到 probe 后单播回一条，让开局的第一秒就能互相看见
 * 每台设备维护一份 peers 表，8 秒没心跳就判定离线。
 */
const PROTOCOL = 'FLASHDROP/1'
const PEER_TTL = 8000

interface SelfInfo {
  id: string
  name: string
  port: number
  platform: Platform
}

interface Beacon {
  t: 'probe' | 'here'
  id: string
  name: string
  port: number
  platform: Platform
}

export class Discovery extends EventEmitter {
  private socket?: dgram.Socket
  private probeTimer?: NodeJS.Timeout
  private sweepTimer?: NodeJS.Timeout
  private peers = new Map<string, Peer>()

  constructor(
    private discoveryPort: number,
    private readSelf: () => SelfInfo,
  ) {
    super()
  }

  start() {
    if (this.socket) return
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    this.socket = socket
    socket.on('error', (err) => {
      console.error('[discovery] socket 错误：', err.message)
    })
    socket.on('message', (buf, rinfo) => this.onMessage(buf, rinfo))
    socket.bind(this.discoveryPort, () => {
      try {
        socket.setBroadcast(true)
      } catch {
        /* 某些网卡不支持广播，忽略 */
      }
      this.probe()
      this.probeTimer = setInterval(() => this.probe(), 2500)
      this.sweepTimer = setInterval(() => this.prune(), 2000)
    })
  }

  stop() {
    if (this.probeTimer) clearInterval(this.probeTimer)
    if (this.sweepTimer) clearInterval(this.sweepTimer)
    this.probeTimer = this.sweepTimer = undefined
    this.socket?.close()
    this.socket = undefined
    this.peers.clear()
  }

  /** 设备改名、端口变化后重新通告一次 */
  announce() {
    this.probe()
  }

  list(): Peer[] {
    return [...this.peers.values()].sort((a, b) => {
      if (a.platform !== b.platform) return a.platform === 'win32' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
  }

  private onMessage(buf: Buffer, rinfo: dgram.RemoteInfo) {
    const text = buf.toString('utf8')
    if (!text.startsWith(PROTOCOL + ' ')) return
    let beacon: Beacon
    try {
      beacon = JSON.parse(text.slice(PROTOCOL.length + 1))
    } catch {
      return
    }
    const self = this.readSelf()
    if (!beacon.id || beacon.id === self.id) return

    if (beacon.t === 'probe') {
      // 有人找我 → 立刻回一条，并且顺手把它记下来
      this.upsert(beacon, rinfo.address)
      this.send({ ...self, t: 'here' }, rinfo.address)
      return
    }
    if (beacon.t === 'here') {
      this.upsert(beacon, rinfo.address)
    }
  }

  private upsert(beacon: Beacon, ip: string) {
    const previous = this.peers.get(beacon.id)
    const peer: Peer = {
      id: beacon.id,
      name: beacon.name || '未命名设备',
      ip,
      port: beacon.port,
      platform: beacon.platform || 'unknown',
      version: '1.0.0',
      lastSeen: Date.now(),
    }
    const changed =
      !previous ||
      previous.name !== peer.name ||
      previous.ip !== peer.ip ||
      previous.port !== peer.port
    this.peers.set(beacon.id, peer)
    if (changed) this.emit('peers', this.list())
  }

  private prune() {
    const deadline = Date.now() - PEER_TTL
    let changed = false
    for (const [id, peer] of this.peers) {
      if (peer.lastSeen < deadline) {
        this.peers.delete(id)
        changed = true
      }
    }
    if (changed) this.emit('peers', this.list())
  }

  private probe() {
    const self = this.readSelf()
    this.send({ ...self, t: 'probe' }, '255.255.255.255')
    // 255.255.255.255 在有多块网卡时只会走默认网卡，这里补上每个网段的定向广播
    for (const addr of broadcastAddresses()) {
      this.send({ ...self, t: 'probe' }, addr)
    }
  }

  private send(beacon: Beacon, address: string) {
    const socket = this.socket
    if (!socket) return
    const payload = Buffer.from(`${PROTOCOL} ${JSON.stringify(beacon)}`)
    try {
      socket.send(payload, 0, payload.length, this.discoveryPort, address, () => {
        /* 目标网段不可达时静默失败即可 */
      })
    } catch {
      /* 忽略 */
    }
  }

  /** 调试用：手工 ping 一个已知 IP，绕过广播被防火墙拦掉的情况 */
  ping(address: string) {
    const self = this.readSelf()
    this.send({ ...self, t: 'probe' }, address)
  }
}

/** 根据每块网卡的 IP + 掩码算出定向广播地址 */
function broadcastAddresses(): string[] {
  const result: string[] = []
  const interfaces = os.networkInterfaces()
  for (const list of Object.values(interfaces)) {
    for (const net of list || []) {
      if (net.family !== 'IPv4' || net.internal) continue
      const parts = net.address.split('.').map(Number)
      const mask = net.netmask.split('.').map(Number)
      if (parts.length !== 4 || mask.length !== 4) continue
      const broadcast = parts.map((p, i) => (p & mask[i]) | (~mask[i] & 255))
      result.push(broadcast.join('.'))
    }
  }
  return [...new Set(result)]
}

/** 是否落在 Tailscale 的 100.64.0.0/10 网段 */
export function isTailscaleIp(ip: string): boolean {
  if (!ip.startsWith('100.')) return false
  const second = Number(ip.split('.')[1])
  return Number.isInteger(second) && second >= 64 && second <= 127
}

/** 本机当前拿到的 Tailscale IPv4，没有就返回空串 */
export function tailscaleAddress(): string {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family !== 'IPv4' || net.internal) continue
      if (isTailscaleIp(net.address)) return net.address
    }
  }
  return ''
}

const TAILSCALE_BINARIES = [
  'C:\\Program Files\\Tailscale\\tailscale.exe',
  'C:\\Program Files (x86)\\Tailscale\\tailscale.exe',
  '/Applications/Tailscale.app/Contents/MacOS/Tailscale',
  '/usr/bin/tailscale',
  '/usr/local/bin/tailscale',
]

/**
 * 探测本机 Tailscale 状态。
 * 只看两件事——网卡上有没有 100.x 地址、默认安装路径在不在，不执行任何 shell 命令，
 * 避免被安全软件拦掉 execFile 时同步抛异常（注册表右键菜单踩过这个坑）。
 */
export function detectTailscale(): TailscaleProbe {
  const ip = tailscaleAddress()
  if (ip) return { installed: true, active: true, ip }
  let installed = false
  try {
    installed = TAILSCALE_BINARIES.some((p) => fs.existsSync(p))
  } catch {
    installed = false
  }
  return { installed, active: false, ip: '' }
}

/**
 * 把用户填的远程地址整理成二维码能用的 URL。
 *  - 省略协议时补 http://
 *  - http 省略端口时补本机服务端口；https 省略端口时保留 443，不擅自加端口
 *  - 丢掉查询串与锚点，末尾统一带 /
 * 非法输入返回空串（调用方会退回局域网地址）。
 */
export function normalizeRemoteUrl(input: string, port: number): string {
  const raw = input.trim()
  if (!raw) return ''
  const withProto = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`
  try {
    const u = new URL(withProto)
    if (!u.hostname) return ''
    if (!u.port && u.protocol === 'http:' && port) u.port = String(port)
    u.search = ''
    u.hash = ''
    if (!u.pathname || u.pathname === '/') u.pathname = '/'
    const out = u.toString()
    return out.endsWith('/') ? out : `${out}/`
  } catch {
    return ''
  }
}

/** 取一个最像局域网地址的本机 IP（给二维码用） */
export function primaryAddress(): string {
  const candidates: string[] = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family !== 'IPv4' || net.internal) continue
      if (net.address.startsWith('169.254.')) continue
      candidates.push(net.address)
    }
  }
  const score = (ip: string) => {
    // Tailscale 在跑时优先用它：这是跨城唯一可达的地址
    if (isTailscaleIp(ip)) return -1
    if (ip.startsWith('192.168.')) return 0
    if (ip.startsWith('10.')) return 1
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2
    return 3
  }
  candidates.sort((a, b) => score(a) - score(b))
  return candidates[0] || '127.0.0.1'
}
