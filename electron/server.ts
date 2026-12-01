import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { newId } from './transfer'
import { mobilePage } from './mobile-page'
import type { IncomingRequest, Platform, Settings } from '../src/shared/types'

export interface SharedFile {
  id: string
  path: string
  name: string
  size: number
}

export interface ServerHooks {
  self(): { id: string; name: string; platform: Platform; port: number }
  settings(): Settings
  /** 让界面弹窗问用户收不收，返回 true 表示接受 */
  askIncoming(request: IncomingRequest): Promise<boolean>
  beginReceive(info: { id: string; fileName: string; size: number; peerName: string }): void
  progressReceive(id: string, bytes: number): void
  endReceive(id: string, savedPath: string): void
  failReceive(id: string, message: string): void
  writeClipboard(text: string): void
  outbox(): SharedFile[]
}

interface SessionFile {
  path: string
  size: number
  received: number
}

interface Session {
  dir: string
  peerName: string
  files: Map<string, SessionFile>
}

const MAX_JSON = 1024 * 1024

/**
 * 局域网的 HTTP 服务。它同时扮演三个角色：
 *  1. 对端设备调用的文件传输 API（offer / status / file）
 *  2. 手机浏览器访问的网页（/）
 *  3. 手机上传、下载、发文字的接口
 */
export class LanServer {
  private server?: http.Server
  private sessions = new Map<string, Session>()
  private actualPort = 0

  constructor(private hooks: ServerHooks) {}

  get port() {
    return this.actualPort
  }

  /** 端口被占用时自动往后找，最多试 10 个 */
  async start(port: number): Promise<number> {
    for (let i = 0; i < 10; i++) {
      const candidate = port + i
      try {
        await this.listen(candidate)
        this.actualPort = candidate
        return candidate
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw err
      }
    }
    throw new Error('43210-43219 端口都被占用了，请在设置里换个端口')
  }

  private listen(port: number) {
    return new Promise<void>((resolve, reject) => {
      const server = http.createServer((req, res) => {
        this.route(req, res).catch((err) => {
          console.error('[lan] 请求处理失败', err)
          if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: 'internal' }))
        })
      })
      server.keepAliveTimeout = 5000
      server.once('error', reject)
      server.listen(port, '0.0.0.0', () => {
        server.removeListener('error', reject)
        server.on('error', (err) => console.error('[lan] server 错误', err))
        this.server = server
        resolve()
      })
    })
  }

  stop() {
    this.server?.close()
    this.server = undefined
    this.sessions.clear()
  }

  private async route(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    const method = req.method || 'GET'
    const pathname = url.pathname

    // 手机端页面与静态信息
    if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      return this.sendHtml(res, mobilePage())
    }
    if (method === 'GET' && pathname === '/api/info') {
      const self = this.hooks.self()
      return this.sendJson(res, 200, {
        ok: true,
        id: self.id,
        name: self.name,
        platform: self.platform,
        allowMobile: this.hooks.settings().allowMobile,
      })
    }

    // ---------- 对端设备接口 ----------
    if (method === 'POST' && pathname === '/api/offer') {
      return this.handleOffer(req, res)
    }
    if (method === 'GET' && pathname === '/api/status') {
      const tid = url.searchParams.get('tid') || ''
      const name = url.searchParams.get('name') || ''
      const session = this.sessions.get(tid)
      const file = session?.files.get(name)
      return this.sendJson(res, 200, { ok: true, received: file?.received || 0 })
    }
    if (method === 'PUT' && pathname === '/api/file') {
      return this.handlePut(req, res, url, false)
    }

    // ---------- 手机接口 ----------
    if (method === 'PUT' && pathname === '/api/upload') {
      if (!this.hooks.settings().allowMobile) {
        return this.sendJson(res, 403, { ok: false, error: '设备已关闭手机访问' })
      }
      return this.handlePut(req, res, url, true)
    }
    if (method === 'GET' && pathname === '/api/outbox') {
      const list = this.hooks.outbox().map((f) => ({ id: f.id, name: f.name, size: f.size }))
      return this.sendJson(res, 200, { ok: true, files: list })
    }
    if (method === 'GET' && pathname.startsWith('/api/outbox/')) {
      return this.serveShared(res, req, decodeURIComponent(pathname.slice('/api/outbox/'.length)))
    }
    if (method === 'POST' && pathname === '/api/clipboard') {
      const body = await readJson(req)
      const text = String(body?.text || '').slice(0, 100 * 1024)
      if (!text.trim()) return this.sendJson(res, 400, { ok: false, error: '内容为空' })
      this.hooks.writeClipboard(text)
      return this.sendJson(res, 200, { ok: true })
    }

    this.sendJson(res, 404, { ok: false, error: 'not found' })
  }

  private async handleOffer(req: http.IncomingMessage, res: http.ServerResponse) {
    const body = await readJson(req)
    const files = Array.isArray(body?.files) ? body.files : []
    const entries = files
      .map((f: any) => ({ name: String(f?.name || ''), size: Number(f?.size) || 0 }))
      .filter((f: { name: string; size: number }) => f.name && f.size >= 0)

    if (entries.length === 0) {
      return this.sendJson(res, 400, { ok: false, reason: 'empty' })
    }

    const request: IncomingRequest = {
      id: newId(),
      fromName: String(body?.from?.name || '未知设备'),
      fromIp: String(req.socket.remoteAddress || '').replace('::ffff:', ''),
      files: entries,
      totalSize: entries.reduce((sum: number, f: { size: number }) => sum + f.size, 0),
    }

    const accepted = await this.hooks.askIncoming(request)
    if (!accepted) {
      return this.sendJson(res, 200, { ok: true, accept: false, reason: 'rejected' })
    }

    // 为这批文件建立会话，记录每个文件最终落在哪个路径
    const dir = this.hooks.settings().downloadDir
    fs.mkdirSync(dir, { recursive: true })
    const session: Session = { dir, peerName: request.fromName, files: new Map() }
    for (const entry of entries) {
      const target = uniquePath(dir, entry.name)
      session.files.set(entry.name, { path: target, size: entry.size, received: 0 })
    }
    this.sessions.set(request.id, session)

    // 会话 30 分钟没动就清掉，避免内存泄漏
    setTimeout(() => this.sessions.delete(request.id), 30 * 60 * 1000)

    this.sendJson(res, 200, { ok: true, accept: true, tid: request.id })
  }

  private async handlePut(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    fromMobile: boolean,
  ) {
    const rawName = url.searchParams.get('name') || 'unnamed'
    const name = decodeURIComponent(rawName).split(/[\\/]/).pop() || 'unnamed'
    const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0)

    let tid = url.searchParams.get('tid') || ''
    let session: Session | undefined = this.sessions.get(tid)
    let fileId: string

    if (fromMobile) {
      // 手机上传：一个请求就是一个独立文件，现场建会话
      const dir = this.hooks.settings().downloadDir
      fs.mkdirSync(dir, { recursive: true })
      tid = newId()
      const target = uniquePath(dir, name)
      const size = Math.max(0, Number(req.headers['content-length']) || 0)
      session = { dir, peerName: '手机', files: new Map([[name, { path: target, size, received: offset }]]) }
      this.sessions.set(tid, session)
      fileId = newId()
      this.hooks.beginReceive({ id: fileId, fileName: name, size, peerName: '手机' })
      setTimeout(() => this.sessions.delete(tid), 30 * 60 * 1000)
    } else {
      if (!session) return this.sendJson(res, 404, { ok: false, error: '会话已失效' })
      const known = session.files.get(name)
      if (!known) return this.sendJson(res, 400, { ok: false, error: '文件名不匹配' })
      // 接收端记录条目的 id 与会话里的文件名一一对应
      fileId = `${tid}::${name}`
      if (known.received === 0) {
        this.hooks.beginReceive({
          id: fileId,
          fileName: name,
          size: known.size,
          peerName: session.peerName,
        })
      }
    }

    if (!session) return this.sendJson(res, 404, { ok: false, error: '会话已失效' })
    const target = session.files.get(name)
    if (!target) return this.sendJson(res, 400, { ok: false, error: '文件名不匹配' })
    const partPath = `${target.path}.part`
    const append = offset > 0 && fs.existsSync(partPath)
    target.received = append ? offset : 0

    const stream = fs.createWriteStream(partPath, append ? { flags: 'a' } : { flags: 'w' })

    let settled = false
    const finalize = () => {
      if (settled) return
      settled = true
      const finished = target.received >= target.size && target.size > 0
      if (!finished) {
        // 客户端断流：保留 .part 供下次续传
        stream.end()
        this.hooks.failReceive(fileId, '传输中断，可重试续传')
        this.sendJson(res, 400, { ok: false, error: 'incomplete' })
        return
      }
      stream.end(() => {
        try {
          fs.renameSync(partPath, target.path)
          this.hooks.endReceive(fileId, target.path)
          this.sendJson(res, 200, { ok: true, path: target.path })
        } catch (err) {
          this.hooks.failReceive(fileId, '保存文件失败')
          this.sendJson(res, 500, { ok: false, error: 'rename failed' })
        }
      })
    }

    req.on('data', (chunk: Buffer) => {
      target.received += chunk.length
      this.hooks.progressReceive(fileId, target.received)
      if (!stream.write(chunk)) req.pause()
    })
    stream.on('drain', () => req.resume())
    req.on('end', finalize)
    req.on('aborted', () => {
      if (settled) return
      settled = true
      stream.end()
      this.hooks.failReceive(fileId, '对方取消或网络断开')
    })
    req.on('error', () => {
      if (settled) return
      settled = true
      stream.end()
      this.hooks.failReceive(fileId, '连接异常')
    })
    stream.on('error', () => {
      if (settled) return
      settled = true
      this.hooks.failReceive(fileId, '写入磁盘失败')
      if (!res.headersSent) this.sendJson(res, 500, { ok: false, error: 'disk' })
    })
  }

  private serveShared(res: http.ServerResponse, req: http.IncomingMessage, id: string) {
    const file = this.hooks.outbox().find((f) => f.id === id)
    if (!file || !fs.existsSync(file.path)) {
      return this.sendJson(res, 404, { ok: false, error: '文件已失效' })
    }
    const stat = fs.statSync(file.path)
    const range = req.headers.range
    const encoded = encodeURIComponent(file.name).replace(/'/g, '%27')

    if (range) {
      const match = /bytes=(\d*)-(\d*)/.exec(range)
      const start = match && match[1] ? Number(match[1]) : 0
      const end = match && match[2] ? Number(match[2]) : stat.size - 1
      res.writeHead(206, {
        'content-type': 'application/octet-stream',
        'content-length': end - start + 1,
        'content-range': `bytes ${start}-${end}/${stat.size}`,
        'accept-ranges': 'bytes',
        'content-disposition': `attachment; filename*=UTF-8''${encoded}`,
      })
      fs.createReadStream(file.path, { start, end }).pipe(res)
      return
    }

    res.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-length': stat.size,
      'accept-ranges': 'bytes',
      'content-disposition': `attachment; filename*=UTF-8''${encoded}`,
    })
    fs.createReadStream(file.path).pipe(res)
  }

  private sendJson(res: http.ServerResponse, status: number, payload: unknown) {
    const body = Buffer.from(JSON.stringify(payload))
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length })
    res.end(body)
  }

  private sendHtml(res: http.ServerResponse, html: string) {
    const body = Buffer.from(html, 'utf8')
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': body.length })
    res.end(body)
  }
}

/** 同名文件自动加 (1)(2)，绝不覆盖用户已有文件 */
export function uniquePath(dir: string, name: string): string {
  const ext = path.extname(name)
  const base = path.basename(name, ext)
  let candidate = path.join(dir, name)
  let index = 1
  while (fs.existsSync(candidate) || fs.existsSync(candidate + '.part')) {
    candidate = path.join(dir, `${base} (${index})${ext}`)
    index++
  }
  return candidate
}

function readJson(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_JSON) {
        req.destroy()
        resolve({})
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        resolve({})
      }
    })
    req.on('error', () => resolve({}))
  })
}
