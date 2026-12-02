import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { CHUNK, createKeyPair, deriveSessionKey, encryptedSize, alignResume, sealChunk } from './crypto-channel'
import type { TransferItem } from '../src/shared/types'

/** 进度回调的最小间隔，避免高速传输时把主进程刷爆 */
const PROGRESS_INTERVAL = 120

/**
 * 出站限速（字节/秒，0 表示不限）。
 * 用「按已发送字节算应该花多少时间，超前就让读流歇一会儿」的朴素节流，
 * 比令牌桶好理解，实测抖动也在可接受范围。
 */
let speedLimitBytes = 0

export function setSpeedLimit(kilobytesPerSecond: number) {
  speedLimitBytes = Math.max(0, Number(kilobytesPerSecond) || 0) * 1024
}

export interface SendTarget {
  id: string
  name: string
  ip: string
  port: number
}

/**
 * 传输任务簿记 + 发送实现。
 *
 * 发送协议（对端就是同一套 HTTP 服务）：
 *   1. POST /api/offer   告诉对方我要发什么，等对方确认
 *   2. GET  /api/status  问对方已经收到多少字节（断点续传用）
 *   3. PUT  /api/file    从断点处开始流式推送文件内容
 */
export class Transfers extends EventEmitter {
  private items = new Map<string, TransferItem>()
  private samples = new Map<string, { bytes: number; at: number }>()
  private timers = new Map<string, NodeJS.Timeout>()
  private cancelers = new Map<string, () => void>()

  list(): TransferItem[] {
    return [...this.items.values()].sort((a, b) => b.startedAt - a.startedAt)
  }

  get(id: string) {
    return this.items.get(id)
  }

  add(item: TransferItem) {
    this.items.set(item.id, item)
    this.emit('change')
    return item
  }

  patch(id: string, patch: Partial<TransferItem>) {
    const item = this.items.get(id)
    if (!item) return
    Object.assign(item, patch)
    this.emit('change')
  }

  /** 收到数据时调用，负责算瞬时速度（指数平滑，避免数字乱跳） */
  progress(id: string, transferred: number) {
    const item = this.items.get(id)
    if (!item) return
    item.transferred = Math.min(transferred, item.size)
    item.status = 'active'

    const now = Date.now()
    const prev = this.samples.get(id)
    if (!prev) {
      this.samples.set(id, { bytes: item.transferred, at: now })
    } else if (now - prev.at >= 200) {
      const instant = (item.transferred - prev.bytes) / ((now - prev.at) / 1000)
      item.speed = item.speed > 0 ? item.speed * 0.55 + instant * 0.45 : instant
      this.samples.set(id, { bytes: item.transferred, at: now })
    }

    // 用定时器节流，保证界面每 ~120ms 才更新一次
    if (!this.timers.has(id)) {
      const timer = setTimeout(() => {
        this.timers.delete(id)
        this.emit('change')
      }, PROGRESS_INTERVAL)
      this.timers.set(id, timer)
    }
  }

  finish(id: string, savedPath?: string) {
    const item = this.items.get(id)
    if (!item) return
    item.status = 'done'
    item.transferred = item.size
    item.speed = 0
    item.endedAt = Date.now()
    if (savedPath) item.savedPath = savedPath
    this.cleanup(id)
    this.emit('change')
  }

  fail(id: string, message: string) {
    const item = this.items.get(id)
    if (!item || item.status === 'canceled') return
    item.status = 'failed'
    item.error = message
    item.speed = 0
    item.endedAt = Date.now()
    this.cleanup(id)
    this.emit('change')
  }

  cancel(id: string) {
    const item = this.items.get(id)
    if (!item) return
    this.cancelers.get(id)?.()
    item.status = 'canceled'
    item.speed = 0
    item.endedAt = Date.now()
    this.cleanup(id)
    this.emit('change')
  }

  onCancel(id: string, fn: () => void) {
    this.cancelers.set(id, fn)
  }

  clearFinished() {
    for (const [id, item] of this.items) {
      if (item.status === 'done' || item.status === 'failed' || item.status === 'canceled') {
        this.items.delete(id)
      }
    }
    this.emit('change')
  }

  private cleanup(id: string) {
    const timer = this.timers.get(id)
    if (timer) clearTimeout(timer)
    this.timers.delete(id)
    this.samples.delete(id)
    this.cancelers.delete(id)
  }
}

/* ---------------------------- 发送端实现 ---------------------------- */

function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

function postJson(
  target: SendTarget,
  urlPath: string,
  payload: unknown,
  timeout = 8000,
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(payload))
    const req = http.request(
      {
        host: target.ip,
        port: target.port,
        path: urlPath,
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': data.length,
        },
        timeout,
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let body: any = text
          try {
            body = JSON.parse(text)
          } catch {
            /* 保持原始字符串 */
          }
          resolve({ status: res.statusCode || 0, body })
        })
      },
    )
    req.on('timeout', () => req.destroy(new Error('对方响应超时')))
    req.on('error', reject)
    req.end(data)
  })
}

function getJson(target: SendTarget, urlPath: string, timeout = 5000): Promise<any> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: target.ip, port: target.port, path: urlPath, method: 'GET', timeout },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
          } catch {
            resolve({})
          }
        })
      },
    )
    req.on('timeout', () => req.destroy(new Error('对方响应超时')))
    req.on('error', reject)
    req.end()
  })
}

/**
 * 把「用户选的东西」摊平成文件清单。
 * 目录会递归展开，并把相对路径带上，对面就能还原出同样的目录结构。
 * 上限 2000 个文件，避免有人误选整个 C 盘把界面卡死。
 */
const MAX_FOLDER_FILES = 2000

function expandEntries(rawPaths: string[]): { path: string; name: string; size: number }[] {
  const out: { path: string; name: string; size: number }[] = []

  const walk = (dir: string, prefix: string, depth: number) => {
    if (depth > 12 || out.length >= MAX_FOLDER_FILES) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (out.length >= MAX_FOLDER_FILES) return
      if (entry.name.startsWith('.')) continue
      const full = path.join(dir, entry.name)
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        walk(full, rel, depth + 1)
        continue
      }
      if (!entry.isFile()) continue
      try {
        const stat = fs.statSync(full)
        if (stat.size >= 0) out.push({ path: full, name: rel, size: stat.size })
      } catch {
        /* 读不到的跳过 */
      }
    }
  }

  for (const raw of rawPaths) {
    try {
      const stat = fs.statSync(raw)
      if (stat.isDirectory()) walk(raw, path.basename(raw), 0)
      else if (stat.isFile()) out.push({ path: raw, name: path.basename(raw), size: stat.size })
    } catch {
      /* 不存在就跳过 */
    }
  }

  return out
}

/** 发送一组文件：先整体发一次 offer 让对方确认，然后逐个文件传。
 * 对方拒绝或中途出错都会把对应记录标成失败，不影响已经发出去的文件。
 */
export async function sendFiles(
  manager: Transfers,
  self: { id: string; name: string },
  target: SendTarget,
  filePaths: string[],
  useEncryption = true,
): Promise<void> {
  const entries = expandEntries(filePaths)

  if (entries.length === 0) return

  const records: TransferItem[] = entries.map((entry) => ({
    id: newId(),
    direction: 'send',
    peerName: target.name,
    fileName: entry.name,
    filePath: entry.path,
    peerIp: target.ip,
    peerPort: target.port,
    size: entry.size,
    transferred: 0,
    speed: 0,
    status: 'waiting',
    startedAt: Date.now(),
    source: 'peer',
  }))
  records.forEach((r) => manager.add(r))

  let batchId = ''
  let sessionKey: Buffer | undefined
  try {
    // 每次传输都生成一对临时 X25519 密钥，传完即弃
    const pair = useEncryption ? createKeyPair() : null
    const { status, body } = await postJson(target, '/api/offer', {
      from: { id: self.id, name: self.name },
      files: entries.map((e) => ({ name: e.name, size: e.size })),
      enc: pair ? { pub: pair.pub } : undefined,
    })
    if (status !== 200 || !body?.accept) {
      const reason =
        body?.reason === 'rejected' ? '对方拒绝了这次传输' : body?.reason || `对方响应异常（${status}）`
      records.forEach((r) => manager.fail(r.id, reason))
      return
    }
    batchId = String(body.tid || '')
    if (pair && body?.enc?.pub) {
      try {
        sessionKey = deriveSessionKey(pair, String(body.enc.pub))
      } catch {
        sessionKey = undefined
      }
    }
    records.forEach((r) => {
      r.batchId = batchId
      r.encrypted = Boolean(sessionKey)
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : '连不上对方设备'
    records.forEach((r) => manager.fail(r.id, message))
    return
  }

  for (let i = 0; i < entries.length; i++) {
    await sendOne(manager, target, batchId, entries[i], records[i], sessionKey)
  }
}

function sendOne(
  manager: Transfers,
  target: SendTarget,
  batchId: string,
  entry: { path: string; name: string; size: number },
  record: TransferItem,
  sessionKey?: Buffer,
): Promise<void> {
  return new Promise((resolve) => {
    const query = new URLSearchParams({ tid: batchId, name: entry.name })

    getJson(target, `/api/status?${query.toString()}`)
      .then((info) => {
        const already = Math.max(0, Math.min(Number(info?.received) || 0, entry.size))
        start(already)
      })
      .catch(() => start(0))

    function start(rawOffset: number) {
      // 加密时接收端只知道「写进去多少明文」，这里换算成块边界：
      // 半块数据没法拼接（GCM tag 绑定整块），一律丢掉重传
      const align = sessionKey ? alignResume(rawOffset) : { plainOffset: rawOffset, cipherOffset: rawOffset }
      const offset = align.plainOffset
      const remaining = entry.size - offset
      if (remaining <= 0) {
        manager.finish(record.id)
        resolve()
        return
      }

      let sent = offset
      let settled = false
      const bodyLength = sessionKey ? encryptedSize(remaining) : remaining
      const req = http.request(
        {
          host: target.ip,
          port: target.port,
          path: `/api/file?${query.toString()}&offset=${align.cipherOffset}`,
          method: 'PUT',
          headers: {
            'content-type': 'application/octet-stream',
            'content-length': bodyLength,
            'x-file-name': encodeURIComponent(entry.name),
            ...(sessionKey ? { 'x-fd-encrypted': '1' } : {}),
          },
        },
        (res) => {
          const chunks: Buffer[] = []
          res.on('data', (c: Buffer) => chunks.push(c))
          res.on('end', () => {
            if (settled) return
            settled = true
            const ok = res.statusCode === 200
            if (ok) manager.finish(record.id)
            else manager.fail(record.id, '对方写入失败')
            resolve()
          })
        },
      )

      manager.onCancel(record.id, () => {
        settled = true
        stream.destroy()
        req.destroy()
        resolve()
      })

      req.on('error', (err) => {
        if (settled) return
        settled = true
        manager.fail(record.id, err.message || '网络中断')
        resolve()
      })

      // 手动灌流：比 pipe 慢一点点，但能精确控制进度、取消与限速
      const stream = fs.createReadStream(entry.path, {
        start: offset,
        highWaterMark: sessionKey ? CHUNK : 64 * 1024,
      })
      const limit = speedLimitBytes
      const limitStart = Date.now()
      let limitedBytes = 0
      /** 限速暂停的结束时刻；在这之前不允许 drain 把流恢复 */
      let throttleUntil = 0
      /** 写不进去的分片先排队，等 drain 再补发，绝不丢 */
      const queue: Buffer[] = []

      const flushQueue = () => {
        while (queue.length) {
          const part = queue[0]
          if (!req.write(part)) return false
          queue.shift()
        }
        return true
      }

      stream.on('data', (plain: Buffer | string) => {
        const chunk = typeof plain === 'string' ? Buffer.from(plain) : plain
        // 加密时按 256KB 切块逐块封帧，进度仍按明文计，UI 上的速度和百分比才对得上
        const parts: Buffer[] = []
        if (sessionKey) {
          for (let i = 0; i < chunk.length; i += CHUNK) {
            parts.push(sealChunk(sessionKey, chunk.subarray(i, Math.min(i + CHUNK, chunk.length))))
          }
        } else {
          parts.push(chunk)
        }
        for (let i = 0; i < parts.length; i++) {
          if (queue.length) {
            queue.push(parts[i])
            continue
          }
          if (!req.write(parts[i])) {
            // 注意：write 返回 false 只表示「缓冲区满了」，这块数据已经进去了。
            // 之前这里把当前块也塞进队列，导致同一帧被写两遍、接收端直接卡住。
            // 真正要排队的是它后面的那些分片。
            for (let j = i + 1; j < parts.length; j++) queue.push(parts[j])
            break
          }
        }
        if (queue.length) stream.pause()

        sent += chunk.length
        manager.progress(record.id, sent)

        if (limit > 0 && !settled) {
          limitedBytes += chunk.length
          const shouldTake = (limitedBytes / limit) * 1000
          const actual = Date.now() - limitStart
          const wait = shouldTake - actual
          if (wait > 20) {
            // 关键：先记下「限速到什么时刻」，drain 看到这个时间没到就不会 resume，
            // 否则接收端一快，drain 会立刻把暂停解掉，限速形同虚设
            const hold = Math.min(wait, 1500)
            throttleUntil = Date.now() + hold
            stream.pause()
            setTimeout(() => {
              throttleUntil = 0
              if (settled) return
              // 排队的分片要在这里补发出去：否则流停着、socket 也早干了，
              // 再也不会有 drain 事件，传输就卡死在半路
              if (queue.length) {
                if (flushQueue()) stream.resume()
                return
              }
              stream.resume()
            }, hold)
          }
        }
      })
      req.on('drain', () => {
        if (Date.now() < throttleUntil) return
        flushQueue()
        if (!queue.length) stream.resume()
      })
      stream.on('end', () => req.end())
      stream.on('error', (err) => {
        if (settled) return
        settled = true
        manager.fail(record.id, err.message)
        req.destroy()
        resolve()
      })
    }
  })
}

/* ---------------------------- 重试 / 续传 ---------------------------- */

/**
 * 失败重试：接收端会话还活着就直接接着传（真正意义上的断点续传），
 * 会话过期了才重新走一次 offer。
 */
export async function retrySend(
  manager: Transfers,
  self: { id: string; name: string },
  item: TransferItem,
): Promise<void> {
  if (!item.filePath || !item.peerIp || !item.peerPort) return
  const target: SendTarget = {
    id: '',
    name: item.peerName,
    ip: item.peerIp,
    port: item.peerPort,
  }
  manager.patch(item.id, { status: 'waiting', error: undefined, speed: 0, endedAt: undefined })

  if (item.batchId) {
    const query = new URLSearchParams({ tid: item.batchId, name: item.fileName })
    const info = await getJson(target, `/api/status?${query.toString()}`).catch(() => null)
    if (info && info.ok) {
      await sendOne(
        manager,
        target,
        item.batchId,
        { path: item.filePath, name: item.fileName, size: item.size },
        item,
      )
      return
    }
  }
  await sendFiles(manager, self, target, [item.filePath])
}

export { newId }
