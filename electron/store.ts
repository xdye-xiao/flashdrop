import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app } from 'electron'
import type { Settings } from '../src/shared/types'

interface Persisted {
  selfId: string
  settings: Settings
}

/**
 * 轻量配置持久化：整个应用只有一份 config.json，
 * 放在系统的 userData 目录里（Windows 下是 %APPDATA%\flashdrop）。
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
      },
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<Persisted>
      return {
        selfId: raw.selfId || fallback.selfId,
        settings: { ...fallback.settings, ...(raw.settings || {}) },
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
}

function randomId(): string {
  const stamp = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 10)
  return `${stamp}${rand}`
}
