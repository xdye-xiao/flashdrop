import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { app } from 'electron'
import type { PairedDevice, Settings } from '../src/shared/types'

interface Persisted {
  selfId: string
  settings: Settings
  paired: PairedDevice[]
}

/**
 * 轻量配置持久化：整个应用只有一份 config.json，
 * 放在系统的 userData 目录里（Windows 下是 %APPDATA%\flashdrop）。
 * 已绑定手机列表也存这里——它们的 token 是长期凭证，必须落盘。
 */
export class Store {
  private file: string
  private data: Persisted

  constructor() {
    const dir = app.getPath('userData')
    fs.mkdirSync(dir, { recursive: true })
    this.file = path.join(dir, 'config.json')
    this.data = this.load()
  }

  private load(): Persisted {
    const fallback: Persisted = {
      selfId: randomId(),
      settings: {
        deviceName: os.hostname() || '我的电脑',
        downloadDir: path.join(app.getPath('downloads'), 'FlashDrop'),
        autoAccept: false,
        allowMobile: true,
        notify: true,
        port: 43210,
        discoveryPort: 48899,
        speedLimit: 0,
        requirePairing: true,
        wechatDir: '',
        shellMenu: true,
        encryptPeer: true,
        themePhotoPath: '',
        remoteUrl: '',
      },
      paired: [],
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<Persisted>
      return {
        selfId: raw.selfId || fallback.selfId,
        settings: { ...fallback.settings, ...(raw.settings || {}) },
        paired: Array.isArray(raw.paired) ? raw.paired : [],
      }
    } catch {
      return fallback
    }
  }

  private persist() {
    try {
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8')
    } catch (err) {
      console.error('[store] 写入配置失败', err)
    }
  }

  get selfId() {
    return this.data.selfId
  }

  get settings(): Settings {
    return this.data.settings
  }

  update(patch: Partial<Settings>): Settings {
    this.data.settings = { ...this.data.settings, ...patch }
    this.persist()
    return this.data.settings
  }

  /** 保证接收目录存在 */
  ensureDownloadDir(): string {
    fs.mkdirSync(this.data.settings.downloadDir, { recursive: true })
    return this.data.settings.downloadDir
  }

  /* ----------------------------- 已绑定设备 ----------------------------- */

  get paired(): PairedDevice[] {
    return this.data.paired
  }

  /** 用 token 反查已绑定设备（每次访问都走这里鉴权） */
  findByToken(token: string): PairedDevice | undefined {
    if (!token) return undefined
    return this.data.paired.find((d) => d.token === token)
  }

  addPaired(input: Omit<PairedDevice, 'id' | 'token'>): PairedDevice {
    const device: PairedDevice = {
      ...input,
      id: randomId().slice(0, 10),
      token: crypto.randomBytes(24).toString('hex'),
    }
    this.data.paired.push(device)
    this.persist()
    return device
  }

  removePaired(id: string) {
    this.data.paired = this.data.paired.filter((d) => d.id !== id)
    this.persist()
  }

  updatePaired(id: string, patch: Partial<PairedDevice>) {
    const idx = this.data.paired.findIndex((d) => d.id === id)
    if (idx < 0) return
    this.data.paired[idx] = { ...this.data.paired[idx], ...patch }
    this.persist()
  }

  /** 手机每次访问刷新活跃时间；只在日期变化时落盘，避免高频写文件 */
  touchPaired(token: string, ip: string) {
    const device = this.findByToken(token)
    if (!device) return
    device.lastSeen = Date.now()
    if (ip) device.ip = ip
    const dayKey = (t: number) => Math.floor(t / 86400000)
    if (dayKey(Date.now()) !== dayKey(device.pairedAt)) this.persist()
  }

  /** 下发给渲染进程的版本，剥掉 token 这种不该外泄的东西 */
  pairedForUi(): PairedDevice[] {
    return this.data.paired.map(({ token, ...rest }) => ({ ...rest, token: '' }))
  }
}

export function randomId(): string {
  const stamp = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 10)
  return `${stamp}${rand}`
}
