import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray,
} from 'electron'
import QRCode from 'qrcode'
import { Store } from './store'
import { History } from './history'
import { Discovery, primaryAddress, detectTailscale, normalizeRemoteUrl } from './discovery'
import { LanServer, type SharedFile } from './server'
import { Transfers, retrySend, sendFiles, setSpeedLimit, newId } from './transfer'
import { scanWechat } from './wechat'
import { installShellMenu, removeShellMenu, sharePathsFromArgv } from './shell-menu'
import type { AppState, IncomingRequest, PairRequest, Peer, Settings } from '../src/shared/types'

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL)



let win: BrowserWindow | null = null
let tray: Tray | null = null
let store: Store
let history: History
let discovery: Discovery
let server: LanServer
let transfers: Transfers

/** 电脑端主动分享给手机的文件（只在内存里存路径，不复制文件） */
const shares = new Map<string, SharedFile>()
/** 等待用户在界面上点「接收 / 拒绝」的请求 */
const pendingIncoming = new Map<string, (accept: boolean) => void>()
/** 等待用户在界面上点「允许接入 / 拒绝」的手机配对请求 */
const pendingPair = new Map<string, (accept: boolean) => void>()

/** 当前有效的配对凭证：二维码里带 token，屏幕上另显示 6 位 code 供手输 */
let pairSession = { token: '', code: '', expiresAt: 0 }
let activePairRequest: PairRequest | null = null

let mobileUrl = ''
let qrDataUrl = ''
/** 自定义主题图的 data URL 缓存（读一次就够，别每次渲染都读盘） */
let themeCache = ''

/* ------------------------------ 窗口 ------------------------------ */

function createWindow() {
  win = new BrowserWindow({
    width: 1080,
    height: 730,
    minWidth: 920,
    minHeight: 620,
    frame: false,
    show: false,
    backgroundColor: '#f4f6fa',
    title: '闪传 FlashDrop',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  win.once('ready-to-show', () => win?.show())
  win.on('closed', () => {
    win = null
  })

  if (isDev) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL as string)
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

/* ---------------------------- 状态广播 ---------------------------- */

let broadcastTimer: NodeJS.Timeout | null = null

function snapshot(): AppState {
  return {
    self: {
      id: store.selfId,
      name: store.settings.deviceName,
      ip: primaryAddress(),
      port: server?.port || store.settings.port,
      platform: process.platform as AppState['self']['platform'],
    },
    settings: store.settings,
    peers: discovery?.list() || [],
    transfers: transfers?.list() || [],
    shares: [...shares.values()].map((f) => ({
      id: f.id,
      name: f.name,
      size: f.size,
      createdAt: 0,
      origin: f.origin,
      from: f.from,
    })),
    paired: store?.pairedForUi() || [],
    stats: history?.stats(7) || emptyStats(),
    mobileUrl,
    qr: qrDataUrl,
    pairCode: pairSession.expiresAt > Date.now() ? pairSession.code : '',
    pairExpiresAt: pairSession.expiresAt > Date.now() ? pairSession.expiresAt : 0,
    pairRequest: activePairRequest,
  }
}

function emptyStats(): AppState['stats'] {
  return {
    totalCount: 0,
    totalBytes: 0,
    todayCount: 0,
    todayBytes: 0,
    sentBytes: 0,
    receivedBytes: 0,
    successRate: 0,
    avgSpeed: 0,
    byKind: [],
    byDay: [],
    topFiles: [],
  }
}

function pushState() {
  if (broadcastTimer) return
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null
    win?.webContents.send('state', snapshot())
  }, 120)
}

function toast(text: string, kind: 'ok' | 'error' = 'ok') {
  win?.webContents.send('toast', { text, kind })
}

/** 把一堆磁盘路径塞进手机分享区，跳过读不到的（比如已经被删掉的文件） */
function addShares(
  paths: string[],
  origin: 'desktop' | 'mobile' = 'desktop',
  from?: { deviceId?: string; deviceName?: string },
): number {
  let added = 0
  for (const target of paths) {
    try {
      const stat = fs.statSync(target)
      if (!stat.isFile()) {
        // 文件夹就先不处理：要么递归打包，要么只收文件，这里选后者
        continue
      }
      const already = [...shares.values()].find((item) => item.path === target)
      if (already) continue
      const id = newId()
      shares.set(id, {
        id,
        path: target,
        name: path.basename(target),
        size: stat.size,
        origin,
        from: from?.deviceName,
        fromDeviceId: from?.deviceId,
      })
      added += 1
    } catch {
      /* 跳过不可读的文件 */
    }
  }
  return added
}

/**
 * 资源管理器右键「用闪传发送到手机」的落地逻辑。
 * 第二个实例把路径通过 argv 传过来，第一个实例负责接管：加进分享区、亮出窗口、打开二维码面板。
 */
function handleShareArgs(paths: string[]) {
  if (!paths.length) return
  const added = addShares(paths)
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()

  const notify = () => {
    if (!win) return
    win.webContents.send('state', snapshot())
    win.webContents.send('qr:open')
    if (added) win.webContents.send('toast', { text: `已加入手机下载列表（${added} 个文件）`, kind: 'ok' })
  }

  // 冷启动时窗口还在加载，消息发早了渲染进程收不到
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', notify)
  else notify()
  pushState()
}

/**
 * 把已经结束的传输写进历史。
 * 传输列表只在内存里，关掉软件就没；历史落盘，统计面板要读它。
 */
function recordHistory() {
  for (const item of transfers.list()) {
    if (item.status !== 'done' && item.status !== 'failed' && item.status !== 'canceled') continue
    if (history.has(item.id)) continue
    const endedAt = item.endedAt || Date.now()
    const seconds = Math.max(1, (endedAt - item.startedAt) / 1000)
    history.record({
      id: item.id,
      direction: item.direction,
      peerName: item.peerName,
      fileName: item.fileName,
      size: item.size,
      status: item.status,
      startedAt: item.startedAt,
      endedAt,
      source: item.source,
      avgSpeed: Math.round(item.size / seconds),
    })
  }
}

/* ---------------------------- 绑定（配对） ---------------------------- */

/**
 * 换一张新的配对凭证。
 * 二维码里带 token，屏幕上另显示 6 位 code——手机摄像头不好使时可以手输。
 * 一旦有手机成功接入就立刻换新，避免一张截图被反复使用。
 */
function rotatePair() {
  pairSession = {
    token: crypto.randomBytes(16).toString('hex'),
    code: String(crypto.randomInt(100000, 1000000)),
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
  }
  computeMobileUrl()
}

function askPair(request: PairRequest): Promise<boolean> {
  const target = win
  if (!target) return Promise.resolve(false)

  return new Promise<boolean>((resolve) => {
    const settle = (accept: boolean) => {
      if (!pendingPair.has(request.id)) return
      pendingPair.delete(request.id)
      clearTimeout(timer)
      resolve(accept)
    }
    const timer = setTimeout(() => settle(false), 60000)
    pendingPair.set(request.id, settle)

    if (target.isMinimized()) target.restore()
    target.show()
    target.focus()
    target.webContents.send('pair', request)
  })
}

async function requestPair(input: {
  token?: string
  code?: string
  deviceName?: string
  platform?: string
  ip: string
}): Promise<{ ok: boolean; error?: string; token?: string; deviceId?: string; name?: string }> {
  const now = Date.now()
  const providedToken = (input.token || '').trim()
  const providedCode = (input.code || '').trim()
  const valid =
    now < pairSession.expiresAt &&
    ((providedToken && providedToken === pairSession.token) || (providedCode && providedCode === pairSession.code))

  if (!valid) {
    return { ok: false, error: '配对码无效或已过期，请在电脑上刷新二维码' }
  }

  const deviceName = input.deviceName || '未命名手机'
  const platform = input.platform || 'mobile'

  // 同一台手机重复扫码：复用原来的绑定，不再新增一条记录
  const existing = store.paired.find((d) => d.name === deviceName && d.ip === input.ip)
  if (existing) {
    rotatePair()
    store.touchPaired(existing.token || '', input.ip)
    pushState()
    return { ok: true, token: existing.token, deviceId: existing.id, name: existing.name }
  }

  const request: PairRequest = {
    id: newId(),
    deviceName,
    platform,
    ip: input.ip,
    code: pairSession.code,
  }
  activePairRequest = request
  pushState()
  const accepted = await askPair(request)
  activePairRequest = null

  if (!accepted) {
    pushState()
    return { ok: false, error: '电脑端拒绝了这次接入' }
  }

  const device = store.addPaired({
    name: deviceName,
    platform,
    ip: input.ip,
    pairedAt: Date.now(),
    lastSeen: Date.now(),
    allowUpload: true,
    allowDownload: true,
  })
  rotatePair()
  pushState()
  toast(`${deviceName} 已绑定`)
  if (store.settings.notify) notify('新设备已绑定', `${deviceName} 现在可以和你互传文件了`)
  return { ok: true, token: device.token, deviceId: device.id, name: device.name }
}

/* ---------------------------- 接收确认 ---------------------------- */

function askIncoming(request: IncomingRequest): Promise<boolean> {
  if (store.settings.autoAccept) return Promise.resolve(true)
  const target = win
  if (!target) return Promise.resolve(false)

  return new Promise<boolean>((resolve) => {
    const settle = (accept: boolean) => {
      if (!pendingIncoming.has(request.id)) return
      pendingIncoming.delete(request.id)
      clearTimeout(timer)
      resolve(accept)
    }
    const timer = setTimeout(() => settle(false), 30000)
    pendingIncoming.set(request.id, settle)

    if (target.isMinimized()) target.restore()
    target.show()
    target.focus()
    target.webContents.send('incoming', request)
  })
}

/* ---------------------------- 服务启动 ---------------------------- */

function computeMobileUrl() {
  // 填了远程地址（Tailscale / 自定义域名）就优先用它，否则退回局域网地址
  const remote = normalizeRemoteUrl(store.settings.remoteUrl, server.port)
  const ip = primaryAddress()
  const base = remote || `http://${ip}:${server.port}/`
  // 二维码带上一次性配对令牌，手机扫到就直接走绑定流程，不用手输
  mobileUrl = pairSession.token ? `${base}${base.includes('?') ? '&' : '?'}t=${pairSession.token}` : base
  QRCode.toDataURL(mobileUrl, {
    margin: 1,
    width: 360,
    errorCorrectionLevel: 'M',
    color: { dark: '#111827', light: '#ffffff' },
  })
    .then((url) => {
      qrDataUrl = url
      pushState()
    })
    .catch(() => {
      qrDataUrl = ''
    })
}

async function startServices() {
  store.ensureDownloadDir()
  history = new History()
  setSpeedLimit(store.settings.speedLimit)

  transfers = new Transfers()
  transfers.on('change', () => {
    recordHistory()
    pushState()
  })

  server = new LanServer({
    self: () => ({
      id: store.selfId,
      name: store.settings.deviceName,
      platform: process.platform as AppState['self']['platform'],
      port: server.port,
    }),
    settings: () => store.settings,
    askIncoming,
    beginReceive: ({ id, fileName, size, peerName, source }) => {
      transfers.add({
        id,
        direction: 'receive',
        peerName,
        fileName,
        size,
        transferred: 0,
        speed: 0,
        status: 'active',
        startedAt: Date.now(),
        source: source || (peerName === '手机' ? 'mobile' : 'peer'),
      })
    },
    progressReceive: (id, bytes) => transfers.progress(id, bytes),
    endReceive: (id, savedPath) => {
      const item = transfers.get(id)
      transfers.finish(id, savedPath)
      if (store.settings.notify) notify('接收完成', `${item?.fileName || '文件'} 已保存`)
      pushState()
    },
    failReceive: (id, message) => {
      transfers.fail(id, message)
      pushState()
    },
    shareUpload: (filePath, from) => {
      if (addShares([filePath], 'mobile', from) > 0) pushState()
    },
    writeClipboard: (text) => {
      clipboard.writeText(text)
      toast('手机发来的文字已复制到剪贴板')
      if (store.settings.notify) notify('收到一段文字', text.slice(0, 60))
    },
    outbox: () => [...shares.values()],

    requestPair,
    findDevice: (token) => store.findByToken(token),
    touchDevice: (token, ip) => store.touchPaired(token, ip),
    unpair: (token) => {
      const device = store.findByToken(token)
      if (device) {
        store.removePaired(device.id)
        pushState()
        toast(`${device.name} 已解绑`)
      }
    },

    beginSharedDownload: ({ id, fileName, size }) => {
      transfers.add({
        id,
        direction: 'send',
        peerName: '手机',
        fileName,
        size,
        transferred: 0,
        speed: 0,
        status: 'active',
        startedAt: Date.now(),
        source: 'mobile',
      })
    },
    progressSharedDownload: (id, bytes) => transfers.progress(id, bytes),
    endSharedDownload: (id) => transfers.finish(id),
  })

  await server.start(store.settings.port)
  if (server.port !== store.settings.port) {
    store.update({ port: server.port })
  }
  rotatePair()

  discovery = new Discovery(store.settings.discoveryPort, () => ({
    id: store.selfId,
    name: store.settings.deviceName,
    port: server.port,
    platform: process.platform as AppState['self']['platform'],
  }))
  discovery.on('peers', () => pushState())
  discovery.start()

  pushState()
}

function notify(title: string, body: string) {
  if (!Notification.isSupported()) return
  if (win?.isFocused()) return
  new Notification({ title, body, silent: false }).show()
}

/* ------------------------------ 托盘 ------------------------------ */

function trayIcon() {
  const file = app.isPackaged
    ? path.join(process.resourcesPath, 'tray.png')
    : path.join(__dirname, '../build/tray.png')
  if (fs.existsSync(file)) {
    return nativeImage.createFromPath(file).resize({ width: 16, height: 16 })
  }
  return nativeImage.createEmpty()
}

function setupTray() {
  try {
    tray = new Tray(trayIcon())
    tray.setToolTip('闪传 FlashDrop · 局域网互传')
    tray.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: '显示主界面',
          click: () => {
            win?.show()
            win?.focus()
          },
        },
        {
          label: '复制手机访问地址',
          click: () => clipboard.writeText(mobileUrl),
        },
        { type: 'separator' },
        { label: '退出', click: () => app.quit() },
      ]),
    )
    tray.on('click', () => {
      win?.show()
      win?.focus()
    })
  } catch (err) {
    console.error('[tray] 创建失败', err)
  }
}

/* ------------------------------ IPC ------------------------------ */

function setupIpc() {
  ipcMain.handle('state:get', () => snapshot())
  ipcMain.handle('qr:get', () => qrDataUrl)

  ipcMain.handle('files:pickFolder', async () => {
    if (!win) return []
    const result = await dialog.showOpenDialog(win, {
      title: '选择要发送的文件夹',
      properties: ['openDirectory'],
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('files:pick', async () => {
    if (!win) return []
    const result = await dialog.showOpenDialog(win, {
      title: '选择要发送的文件',
      properties: ['openFile', 'multiSelections'],
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('send:files', async (_e, peer: Peer, paths: string[]) => {
    if (!peer?.ip || !paths?.length) return
    await sendFiles(transfers, { id: store.selfId, name: store.settings.deviceName }, peer, paths, store.settings.encryptPeer)
  })

  ipcMain.handle('incoming:answer', (_e, id: string, accept: boolean) => {
    pendingIncoming.get(id)?.(accept)
  })

  /* --------------------------- 绑定相关 IPC --------------------------- */

  ipcMain.handle('pair:answer', (_e, id: string, accept: boolean) => {
    pendingPair.get(id)?.(accept)
  })

  ipcMain.handle('pair:refresh', () => {
    rotatePair()
    pushState()
    return { url: mobileUrl, code: pairSession.code, expiresAt: pairSession.expiresAt }
  })

  ipcMain.handle('pair:revoke', (_e, id: string) => {
    store.removePaired(id)
    pushState()
  })

  ipcMain.handle('pair:permission', (_e, id: string, patch: { allowUpload?: boolean; allowDownload?: boolean }) => {
    store.updatePaired(id, patch)
    pushState()
  })

  ipcMain.handle('history:clear', () => {
    history.clear()
    pushState()
  })

  ipcMain.handle('transfer:cancel', (_e, id: string) => {
    transfers.cancel(id)
  })

  ipcMain.handle('transfer:retry', async (_e, id: string) => {
    const item = transfers.get(id)
    if (!item) return
    await retrySend(transfers, { id: store.selfId, name: store.settings.deviceName }, item)
  })

  ipcMain.handle('transfer:clear', () => {
    transfers.clearFinished()
  })

  ipcMain.handle('settings:update', async (_e, patch: Partial<Settings>) => {
    const before = { ...store.settings }
    const next = store.update(patch)
    if (next.deviceName !== before.deviceName) discovery.announce()
    if (next.speedLimit !== before.speedLimit) setSpeedLimit(next.speedLimit)
    if (next.port !== before.port) {
      server.stop()
      await server.start(next.port)
      store.update({ port: server.port })
      computeMobileUrl()
    }
    if (next.remoteUrl !== before.remoteUrl) computeMobileUrl()
    if (next.downloadDir !== before.downloadDir) store.ensureDownloadDir()
    if (next.shellMenu !== before.shellMenu) {
      if (next.shellMenu) {
        installShellMenu(process.execPath).then((ok) => {
          toast(ok ? '已加入资源管理器右键菜单' : '写入右键菜单失败', ok ? 'ok' : 'error')
        })
      } else {
        removeShellMenu().then((ok) => {
          toast(ok ? '已移除右键菜单' : '移除右键菜单失败', ok ? 'ok' : 'error')
        })
      }
    }
    pushState()
    return next
  })

  ipcMain.handle('settings:pickDir', async () => {
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      title: '选择文件保存位置',
      defaultPath: store.settings.downloadDir,
      properties: ['openDirectory', 'createDirectory'],
    })
    return result.canceled ? null : result.filePaths[0]
  })

  /* --------------------- 远程访问（Tailscale） --------------------- */
  ipcMain.handle('tailscale:probe', () => detectTailscale())
  ipcMain.handle('tailscale:openDownload', () => {
    shell.openExternal('https://tailscale.com/download').catch(() => {})
  })

  /* ------------------------- 自定义主题图 -------------------------
     用户在设置里挑一张自己的图（比如喜欢的角色海报），压到 1280 宽存成 jpg，
     再以 data URL 交给渲染层。图不进 state 快照——那玩意每传一个分片就推一次，
     塞进几百 KB 的 base64 会把 IPC 拖垮。
     这里不做任何内置素材分发，用哪张图由用户自己决定。 */
  ipcMain.handle('theme:pick', async () => {
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      title: '选一张图作为本机卡片的主题图',
      properties: ['openFile'],
      filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }],
    })
    if (result.canceled || !result.filePaths.length) return null
    const img = nativeImage.createFromPath(result.filePaths[0])
    if (img.isEmpty()) return null
    const resized = img.getSize().width > 1280 ? img.resize({ width: 1280, quality: 'good' }) : img
    const file = path.join(app.getPath('userData'), 'theme.jpg')
    fs.writeFileSync(file, resized.toJPEG(84))
    store.update({ themePhotoPath: file })
    themeCache = `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`
    pushState()
    return themeCache
  })

  ipcMain.handle('theme:image', () => {
    if (themeCache) return themeCache
    const file = store.settings.themePhotoPath
    if (!file || !fs.existsSync(file)) return ''
    themeCache = `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`
    return themeCache
  })

  ipcMain.handle('theme:clear', () => {
    const file = store.settings.themePhotoPath
    if (file && fs.existsSync(file)) {
      try {
        fs.rmSync(file, { force: true })
      } catch {
        /* 删不掉就算了，配置清掉即可 */
      }
    }
    themeCache = ''
    store.update({ themePhotoPath: '' })
    pushState()
    return ''
  })

  ipcMain.handle('share:toPhone', (_e, paths: string[]) => {
    addShares(paths)
    pushState()
    return [...shares.values()]
  })

  ipcMain.handle('share:remove', (_e, id: string) => {
    shares.delete(id)
    pushState()
  })

  /* ------------------------- 微信文件（只读本地已下载的文件） ------------------------- */
  ipcMain.handle('wechat:scan', (_e, days: number) => scanWechat(store.settings.wechatDir, days))

  ipcMain.handle('wechat:pickDir', async () => {
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      title: '选择微信文件目录（微信 → 设置 → 文件管理 里可以看到）',
      properties: ['openDirectory'],
    })
    if (result.canceled) return null
    const dir = result.filePaths[0]
    store.update({ wechatDir: dir })
    return dir
  })

  ipcMain.handle('shell:openDir', (_e, target: string) => {
    if (target && fs.existsSync(target)) shell.openPath(target)
  })

  ipcMain.handle('shell:openPath', (_e, target: string) => {
    if (target && fs.existsSync(target)) shell.showItemInFolder(target)
  })

  ipcMain.handle('clipboard:write', (_e, text: string) => {
    clipboard.writeText(String(text || ''))
  })

  ipcMain.on('window:min', () => win?.minimize())
  ipcMain.on('window:max', () => {
    if (!win) return
    win.isMaximized() ? win.unmaximize() : win.maximize()
  })
  ipcMain.on('window:close', () => win?.close())
}

/* ---------------------------- 生命周期 ---------------------------- */

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
    const paths = sharePathsFromArgv(argv)
    if (paths.length) handleShareArgs(paths)
  })

  app.whenReady().then(async () => {
    store = new Store()
    setupIpc()
    await startServices()
    createWindow()
    setupTray()

    // 右键菜单：设置里开着就（幂等地）写注册表，关掉就删干净
    if (store.settings.shellMenu) {
      installShellMenu(process.execPath).catch(() => {})
    }

    // 冷启动就是被右键菜单拉起来的，这时候窗口刚建好
    const startupPaths = sharePathsFromArgv(process.argv)
    if (startupPaths.length) handleShareArgs(startupPaths)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  app.on('before-quit', () => {
    discovery?.stop()
    server?.stop()
  })
}
