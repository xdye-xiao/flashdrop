import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { newId } from './transfer'
import { mobilePage } from './mobile-page'
import { fingerprintOfFile } from './fingerprint'
import { CHUNK, FRAME_OVERHEAD, ChunkDecoder, createKeyPair, deriveSessionKey } from './crypto-channel'
import type { IncomingRequest, PairedDevice, Platform, Settings } from '../src/shared/types'

export interface SharedFile {
  id: string
  path: string
  name: string
  size: number
  /** 谁放进分享区的：电脑主动分享的，还是手机传上来的 */
  origin: 'desktop' | 'mobile'
  /** 手机上传时记录是哪个设备传的，用来在界面区分「电脑发的」和「别的手机发的」 */
  from?: string
  fromDeviceId?: string
}

export interface ServerHooks {
  self(): { id: string; name: string; platform: Platform; port: number }
  settings(): Settings
  /** 让界面弹窗问用户收不收，返回 true 表示接受 */
  askIncoming(request: IncomingRequest): Promise<boolean>
  beginReceive(info: {
    id: string
    fileName: string
    size: number
    peerName: string
    source?: 'peer' | 'mobile'
  }): void
  progressReceive(id: string, bytes: number): void
  endReceive(id: string, savedPath: string): void
  failReceive(id: string, message: string): void
  writeClipboard(text: string): void
  outbox(): SharedFile[]

  /* --------------------------- 绑定相关 --------------------------- */
  /** 校验手机提交的配对凭证，通过后由主进程签发长期令牌 */
  requestPair(body: { token?: string; code?: string; deviceName?: string; platform?: string; ip: string }):
    Promise<{ ok: boolean; error?: string; token?: string; deviceId?: string; name?: string }>
  /** 用长期令牌反查设备 */
  findDevice(token: string): PairedDevice | undefined
  /** 刷新设备活跃时间 */
  touchDevice(token: string, ip: string): void
  /** 手机端主动解绑 */
  unpair(token: string): void
  /** 手机上传完成后把文件放进分享区，其他手机就能看到并下载（手机 ↔ 手机经电脑中转） */
  shareUpload?(filePath: string, from?: { deviceId?: string; deviceName?: string }): void
  /** 手机从电脑下载共享文件时的进度回调，用于统计与传输列表 */
  beginSharedDownload(info: { id: string; fileName: string; size: number }): void
  progressSharedDownload(id: string, bytes: number): void
  endSharedDownload(id: string): void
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
  /** 对方要求端到端加密时才有：本次会话的 AES-256-GCM 密钥 */
  encKey?: Buffer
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
    const remoteIp = String(req.socket.remoteAddress || '').replace('::ffff:', '')

    // 手机端页面与公开信息（不需要配对）
    if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      return this.sendHtml(res, mobilePage())
    }
    if (method === 'GET' && pathname === '/manifest.webmanifest') {
      const self = this.hooks.self()
      return this.sendJson(res, 200, {
        name: `闪传 · ${self.name}`,
        short_name: '闪传',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f2f4f8',
        theme_color: '#2f6bff',
        icons: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }],
      })
    }
    if (method === 'GET' && (pathname === '/icon-512.png' || pathname === '/apple-touch-icon.png')) {
      return this.sendIcon(res)
    }
    if (method === 'GET' && pathname === '/api/info') {
      const self = this.hooks.self()
      return this.sendJson(res, 200, {
        ok: true,
        id: self.id,
        name: self.name,
        platform: self.platform,
        allowMobile: this.hooks.settings().allowMobile,
        requirePairing: this.hooks.settings().requirePairing,
      })
    }
    if (method === 'POST' && pathname === '/api/pair') {
      return this.handlePair(req, res, remoteIp)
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

    /* ---------- 以下全部是手机接口，必须通过绑定校验 ---------- */

    if (method === 'GET' && pathname === '/api/me') {
      const device = this.auth(req, res, url)
      if (!device) return
      return this.sendJson(res, 200, {
        ok: true,
        name: this.hooks.self().name,
        device: { id: device.id, name: device.name, allowUpload: device.allowUpload, allowDownload: device.allowDownload },
      })
    }

    if (method === 'POST' && pathname === '/api/unpair') {
      const device = this.auth(req, res, url)
      if (!device) return
      this.hooks.unpair(device.token || '')
      return this.sendJson(res, 200, { ok: true })
    }

    if (method === 'PUT' && pathname === '/api/upload') {
      const device = this.auth(req, res, url)
      if (!device) return
      if (!this.hooks.settings().allowMobile) {
        return this.sendJson(res, 403, { ok: false, error: '电脑端已关闭手机访问' })
      }
      if (!device.open && !device.allowUpload) {
        return this.sendJson(res, 403, { ok: false, error: '这台手机没有上传权限，请在电脑端开启' })
      }
      return this.handlePut(req, res, url, true, device)
    }

    if (method === 'GET' && pathname === '/api/exists') {
      const device = this.auth(req, res, url)
      if (!device) return
      const rel = sanitizeRelative(decodeURIComponent(url.searchParams.get('name') || ''))
      const size = Number(url.searchParams.get('size')) || 0
      const sig = String(url.searchParams.get('sig') || '')
      const hit = this.findExisting(rel, size, sig)
      // 命中秒传说明这份文件本来就该进分享区（手机想把它送到这台电脑），
      // 顺手登记一下，其他手机才能看到并下载
      if (hit) this.hooks.shareUpload?.(hit, { deviceId: device.id, deviceName: device.name })
      return this.sendJson(res, 200, { ok: true, exists: Boolean(hit), path: hit || '' })
    }

    if (method === 'GET' && pathname === '/api/outbox') {
      const device = this.auth(req, res, url)
      if (!device) return
      if (!device.open && !device.allowDownload) {
        return this.sendJson(res, 200, { ok: true, files: [], denied: true })
      }
      const list = this.hooks
        .outbox()
        // 自己刚传上来的文件不再出现在自己的下载列表里，否则看着像是「电脑又发回来了」
        .filter((f) => !(f.fromDeviceId && f.fromDeviceId === device.id))
        .map((f) => ({ id: f.id, name: f.name, size: f.size, origin: f.origin, from: f.from }))
      return this.sendJson(res, 200, { ok: true, files: list })
    }

    if (method === 'GET' && pathname.startsWith('/api/outbox/')) {
      const device = this.auth(req, res, url)
      if (!device) return
      if (!device.open && !device.allowDownload) {
        return this.sendJson(res, 403, { ok: false, error: '没有下载权限' })
      }
      return this.serveShared(res, req, decodeURIComponent(pathname.slice('/api/outbox/'.length)))
    }

    if (method === 'POST' && pathname === '/api/clipboard') {
      const device = this.auth(req, res, url)
      if (!device) return
      if (!device.open && !device.allowUpload) {
        return this.sendJson(res, 403, { ok: false, error: '没有权限' })
      }
      const body = await readJson(req)
      const text = String(body?.text || '').slice(0, 100 * 1024)
      if (!text.trim()) return this.sendJson(res, 400, { ok: false, error: '内容为空' })
      this.hooks.writeClipboard(text)
      return this.sendJson(res, 200, { ok: true })
    }

    this.sendJson(res, 404, { ok: false, error: 'not found' })
  }

  /**
   * 手机端鉴权。
   * 关闭配对模式时放行一切（老行为），打开时必须带有效令牌。
   * 令牌可放在请求头，也可以放在查询串里——下载链接是浏览器直接打开的，
   * 没法给它加请求头，所以 ?pt= 这条通道必须留着。
   */
  private auth(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
  ): { id: string; name: string; allowUpload: boolean; allowDownload: boolean; token?: string; open?: boolean } | null {
    if (!this.hooks.settings().requirePairing) {
      return { id: 'open', name: '未配对访客', allowUpload: true, allowDownload: true, open: true }
    }
    const token = String(req.headers['x-pair-token'] || url.searchParams.get('pt') || '')
    const device = this.hooks.findDevice(token)
    if (!device) {
      this.sendJson(res, 401, { ok: false, error: '未绑定', needPair: true })
      return null
    }
    const ip = String(req.socket.remoteAddress || '').replace('::ffff:', '')
    this.hooks.touchDevice(token, ip)
    return device
  }

  private async handlePair(req: http.IncomingMessage, res: http.ServerResponse, ip: string) {
    const body = await readJson(req)
    const result = await this.hooks.requestPair({
      token: body?.token ? String(body.token) : '',
      code: body?.code ? String(body.code) : '',
      deviceName: body?.deviceName ? String(body.deviceName).slice(0, 60) : '',
      platform: body?.platform ? String(body.platform).slice(0, 20) : '',
      ip,
    })
    if (!result.ok) {
      return this.sendJson(res, 200, { ok: false, error: result.error || '配对失败' })
    }
    return this.sendJson(res, 200, { ok: true, token: result.token, deviceId: result.deviceId, name: result.name })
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

    // 端到端加密协商：对方带了临时公钥就回一个自己的，双方 ECDH 出同一个会话密钥
    let encReply: { pub: string } | undefined
    const peerPub = typeof body?.enc?.pub === 'string' ? body.enc.pub : ''
    if (peerPub) {
      try {
        const pair = createKeyPair()
        session.encKey = deriveSessionKey(pair, peerPub)
        encReply = { pub: pair.pub }
      } catch {
        session.encKey = undefined
      }
    }
    for (const entry of entries) {
      const target = relTarget(dir, entry.name)
      session.files.set(entry.name, { path: target, size: entry.size, received: 0 })
    }
    this.sessions.set(request.id, session)

    // 会话 30 分钟没动就清掉，避免内存泄漏
    setTimeout(() => this.sessions.delete(request.id), 30 * 60 * 1000)

    this.sendJson(res, 200, { ok: true, accept: true, tid: request.id, enc: encReply })
  }

  private async handlePut(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    fromMobile: boolean,
    device?: { id: string; name: string },
  ) {
    const rawName = url.searchParams.get('name') || 'unnamed'
    // 取相对路径（目录传输时带 /），只做显示与落盘用，真正落点由下面的 relTarget 决定
    const relPath = sanitizeRelative(decodeURIComponent(rawName))
    const name = relPath.split(/[\\/]/).pop() || 'unnamed'
    const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0)

    let tid = url.searchParams.get('tid') || ''
    let session: Session | undefined = this.sessions.get(tid)
    let fileId: string

    if (fromMobile) {
      // 手机上传：一个请求就是一个独立文件，现场建会话
      const dir = this.hooks.settings().downloadDir
      fs.mkdirSync(dir, { recursive: true })
      tid = newId()
      const target = relTarget(dir, relPath)
      const size = Math.max(0, Number(req.headers['content-length']) || 0)
      // 记下真实设备名，桌面端才能显示「来自 某某的手机」，而不是笼统一个「手机」
      const who = device?.name || '手机'
      session = { dir, peerName: who, files: new Map([[relPath, { path: target, size, received: offset }]]) }
      this.sessions.set(tid, session)
      fileId = newId()
      this.hooks.beginReceive({ id: fileId, fileName: name, size, peerName: who, source: 'mobile' })
      setTimeout(() => this.sessions.delete(tid), 30 * 60 * 1000)
    } else {
      if (!session) return this.sendJson(res, 404, { ok: false, error: '会话已失效' })
      const known = session.files.get(relPath)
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
    const target = session.files.get(relPath)
    if (!target) return this.sendJson(res, 400, { ok: false, error: '文件名不匹配' })
    const encKey = session.encKey
    // 加密流里 offset 是密文长度；接收端只认「完整分块」的明文边界，半块直接丢掉重传
    const plainStart = encKey ? Math.floor(offset / (CHUNK + FRAME_OVERHEAD)) * CHUNK : offset
    const partPath = `${target.path}.part`
    const append = plainStart > 0 && fs.existsSync(partPath)
    target.received = append ? plainStart : 0
    if (append) {
      try {
        fs.truncateSync(partPath, plainStart)
      } catch {
        /* 截断失败就让接下来的写入覆盖它 */
      }
    }

    const stream = fs.createWriteStream(
      partPath,
      append ? { flags: 'r+', start: plainStart } : { flags: 'w' },
    )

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
          if (fromMobile) {
            this.hooks.shareUpload?.(target.path, { deviceId: device?.id, deviceName: device?.name })
          }
          this.sendJson(res, 200, { ok: true, path: target.path })
        } catch (err) {
          this.hooks.failReceive(fileId, '保存文件失败')
          this.sendJson(res, 500, { ok: false, error: 'rename failed' })
        }
      })
    }

    const writePlain = (buf: Buffer) => {
      target.received += buf.length
      this.hooks.progressReceive(fileId, target.received)
      if (!stream.write(buf)) req.pause()
    }

    if (encKey) {
      const decoder = new ChunkDecoder(encKey)
      let broken = false
      req.on('data', (chunk: Buffer) => {
        if (broken || settled) return
        try {
          for (const plain of decoder.push(chunk)) writePlain(plain)
        } catch {
          broken = true
          settled = true
          stream.end()
          this.hooks.failReceive(fileId, '解密失败：数据被改动或密钥不匹配')
          if (!res.headersSent) this.sendJson(res, 400, { ok: false, error: 'decrypt' })
          req.destroy()
        }
      })
      req.on('end', () => {
        if (broken || settled) return
        try {
          decoder.end()
        } catch {
          settled = true
          stream.end()
          this.hooks.failReceive(fileId, '密文不完整，文件被截断')
          if (!res.headersSent) this.sendJson(res, 400, { ok: false, error: 'truncated' })
          return
        }
        finalize()
      })
    } else {
      req.on('data', (chunk: Buffer) => {
        if (settled) return
        writePlain(chunk)
      })
      req.on('end', finalize)
    }
    stream.on('drain', () => req.resume())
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

  /** 秒传：接收目录里已经有同名同大小且采样指纹一致的文件，就认为已经收到过 */
  private findExisting(rel: string, size: number, sig: string): string | null {
    if (!rel || !size || !sig) return null
    const dir = this.hooks.settings().downloadDir
    const parts = rel.split('/')
    const fileName = parts.pop() as string
    const baseDir = parts.length ? path.join(dir, ...parts.slice(0, 12)) : dir
    const candidates = [path.join(baseDir, fileName), path.join(dir, fileName)]
    // 接收端遇到重名会存成 name (1).ext，这里顺手把同名前缀的几个也试一下
    const ext = path.extname(fileName)
    const stem = path.basename(fileName, ext)
    for (let i = 1; i <= 5; i++) candidates.push(path.join(baseDir, `${stem} (${i})${ext}`))

    for (const candidate of candidates) {
      try {
        const stat = fs.statSync(candidate)
        if (!stat.isFile() || stat.size !== size) continue
        if (fingerprintOfFile(candidate) === sig) return candidate
      } catch {
        /* 不存在就下一个 */
      }
    }
    return null
  }

  private serveShared(res: http.ServerResponse, req: http.IncomingMessage, id: string) {
    const file = this.hooks.outbox().find((f) => f.id === id)
    if (!file || !fs.existsSync(file.path)) {
      return this.sendJson(res, 404, { ok: false, error: '文件已失效' })
    }
    const stat = fs.statSync(file.path)
    const range = req.headers.range
    const encoded = encodeURIComponent(file.name).replace(/'/g, '%27')

    // 下载也算一次传输，进传输列表和统计
    const dlId = `dl${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    this.hooks.beginSharedDownload({ id: dlId, fileName: file.name, size: stat.size })
    let settled = false
    const settle = () => {
      if (settled) return
      settled = true
      if (res.writableFinished) this.hooks.endSharedDownload(dlId)
    }
    res.on('close', settle)
    res.on('finish', settle)

    let start = 0
    let end = stat.size - 1
    if (range) {
      const match = /bytes=(\d*)-(\d*)/.exec(range)
      start = match && match[1] ? Number(match[1]) : 0
      end = match && match[2] ? Number(match[2]) : stat.size - 1
      res.writeHead(206, {
        'content-type': 'application/octet-stream',
        'content-length': end - start + 1,
        'content-range': `bytes ${start}-${end}/${stat.size}`,
        'accept-ranges': 'bytes',
        'content-disposition': `attachment; filename*=UTF-8''${encoded}`,
      })
    } else {
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': stat.size,
        'accept-ranges': 'bytes',
        'content-disposition': `attachment; filename*=UTF-8''${encoded}`,
      })
    }

    let sent = 0
    const stream = fs.createReadStream(file.path, { start, end })
    stream.on('data', (chunk: Buffer) => {
      sent += chunk.length
      this.hooks.progressSharedDownload(dlId, sent)
    })
    stream.on('error', () => {
      res.destroy()
    })
    stream.pipe(res)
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

  /** 手机「添加到主屏幕」用的图标，打包后在 resources 里，开发时回落到 build 目录 */
  private sendIcon(res: http.ServerResponse) {
    const candidates = [
      process.resourcesPath ? path.join(process.resourcesPath, 'icon.png') : '',
      path.join(__dirname, '../build/icon.png'),
    ]
    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate)) {
        const body = fs.readFileSync(candidate)
        res.writeHead(200, {
          'content-type': 'image/png',
          'content-length': body.length,
          'cache-control': 'public, max-age=86400',
        })
        return res.end(body)
      }
    }
    return this.sendJson(res, 404, { ok: false, error: '没有图标' })
  }
}

/** 去掉绝对路径与 .. 段，只保留安全的相对路径 */
export function sanitizeRelative(raw: string): string {
  const parts = raw
    .replace(/^[a-zA-Z]:/, '')
    .split(/[\\/]+/)
    .filter((part) => part && part !== '.' && part !== '..')
  return parts.join('/') || 'unnamed'
}

/**
 * 把相对路径落到接收目录下：逐级建目录，末级重名自动加序号。
 * 这样传一个文件夹过来，对面看到的就是同样的目录结构，而不是一堆平铺的文件。
 */
export function relTarget(dir: string, rawRelative: string): string {
  const rel = sanitizeRelative(rawRelative)
  const parts = rel.split('/')
  const fileName = parts.pop() as string
  const targetDir = parts.length ? path.join(dir, ...parts.slice(0, 12)) : dir
  try {
    fs.mkdirSync(targetDir, { recursive: true })
  } catch {
    return uniquePath(dir, fileName)
  }
  return uniquePath(targetDir, fileName)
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
