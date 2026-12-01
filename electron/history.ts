import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import type { DayStat, FileKindStat, HistoryEntry, Stats } from '../src/shared/types'

const MAX_ENTRIES = 3000

/** 按扩展名归类，用于统计面板的「文件类型分布」 */
const KIND_MAP: Record<string, string> = {
  jpg: '图片', jpeg: '图片', png: '图片', gif: '图片', webp: '图片', heic: '图片', bmp: '图片', svg: '图片',
  mp4: '视频', mov: '视频', mkv: '视频', avi: '视频', webm: '视频', flv: '视频',
  mp3: '音频', wav: '音频', flac: '音频', m4a: '音频', aac: '音频',
  zip: '压缩包', rar: '压缩包', '7z': '压缩包', tar: '压缩包', gz: '压缩包',
  pdf: '文档', doc: '文档', docx: '文档', xls: '文档', xlsx: '文档', ppt: '文档', pptx: '文档',
  txt: '文档', md: '文档', csv: '文档',
  exe: '程序', msi: '程序', apk: '程序', dmg: '程序', appimage: '程序',
}

export function fileKind(name: string): string {
  const ext = path.extname(name).slice(1).toLowerCase()
  return KIND_MAP[ext] || '其他'
}

/**
 * 传输历史。之前的版本只存在内存里，关掉软件统计就没了——
 * 这里落一份 JSON 到 userData，重启后还能看历史与统计。
 */
export class History {
  private file: string
  private entries: HistoryEntry[] = []

  constructor() {
    const dir = app.getPath('userData')
    fs.mkdirSync(dir, { recursive: true })
    this.file = path.join(dir, 'history.json')
    this.load()
  }

  private load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (Array.isArray(raw)) this.entries = raw.filter((e) => e && e.id)
    } catch {
      this.entries = []
    }
  }

  private persist() {
    try {
      fs.writeFileSync(this.file, JSON.stringify(this.entries), 'utf8')
    } catch (err) {
      console.error('[history] 写入失败', err)
    }
  }

  has(id: string) {
    return this.entries.some((e) => e.id === id)
  }

  record(entry: HistoryEntry) {
    if (this.has(entry.id)) return
    this.entries.push(entry)
    if (this.entries.length > MAX_ENTRIES) {
      this.entries = this.entries.slice(-MAX_ENTRIES)
    }
    this.persist()
  }

  all(): HistoryEntry[] {
    return this.entries.slice().reverse()
  }

  clear() {
    this.entries = []
    this.persist()
  }

  stats(days = 7): Stats {
    const done = this.entries.filter((e) => e.status === 'done')
    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)
    const todayTs = startOfToday.getTime()

    const totalBytes = done.reduce((s, e) => s + e.size, 0)
    const todayList = done.filter((e) => e.endedAt >= todayTs)

    const kindBucket = new Map<string, FileKindStat>()
    for (const e of done) {
      const kind = fileKind(e.fileName)
      const cur = kindBucket.get(kind) || { kind, count: 0, bytes: 0 }
      cur.count += 1
      cur.bytes += e.size
      kindBucket.set(kind, cur)
    }

    const byDay: DayStat[] = []
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(todayTs - i * 86400000)
      const key = `${d.getMonth() + 1}/${d.getDate()}`
      const from = d.getTime()
      const to = from + 86400000
      const list = done.filter((e) => e.endedAt >= from && e.endedAt < to)
      byDay.push({
        day: key,
        count: list.length,
        bytes: list.reduce((s, e) => s + e.size, 0),
      })
    }

    const speeds = done.filter((e) => e.avgSpeed > 0).map((e) => e.avgSpeed)

    return {
      totalCount: done.length,
      totalBytes,
      todayCount: todayList.length,
      todayBytes: todayList.reduce((s, e) => s + e.size, 0),
      sentBytes: done.filter((e) => e.direction === 'send').reduce((s, e) => s + e.size, 0),
      receivedBytes: done.filter((e) => e.direction === 'receive').reduce((s, e) => s + e.size, 0),
      successRate: this.entries.length ? Math.round((done.length / this.entries.length) * 100) : 0,
      avgSpeed: speeds.length ? Math.round(speeds.reduce((s, v) => s + v, 0) / speeds.length) : 0,
      byKind: [...kindBucket.values()].sort((a, b) => b.bytes - a.bytes),
      byDay,
      topFiles: done.slice().sort((a, b) => b.size - a.size).slice(0, 5),
    }
  }
}
