import fs from 'node:fs'
import path from 'node:path'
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
import { Discovery, primaryAddress } from './discovery'
import { LanServer, type SharedFile } from './server'
import { Transfers, retrySend, sendFiles, newId } from './transfer'
import type { AppState, IncomingRequest, Peer, Settings } from '../src/shared/types'

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL)

let win: BrowserWindow | null = null
let tray: Tray | null = null
let store: Store
let discovery: Discovery
let server: LanServer
let transfers: Transfers

/** 电脑端主动分享给手机的文件（只在内存里存路径，不复制文件） */
const shares = new Map<string, SharedFile>()
/** 等待用户在界面上点「接收 / 拒绝」的请求 */
const pendingIncoming = new Map<string, (accept: boolean) => void>()

let mobileUrl = ''
let qrDataUrl = ''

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
    })),
    mobileUrl,
    qr: qrDataUrl,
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
  const ip = primaryAddress()
  mobileUrl = `http://${ip}:${server.port}/`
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

  transfers = new Transfers()
  transfers.on('change', () => pushState())

  server = new LanServer({
    self: () => ({
      id: store.selfId,
      name: store.settings.deviceName,
      platform: process.platform as AppState['self']['platform'],
      port: server.port,
    }),
    settings: () => store.settings,
    askIncoming,
    beginReceive: ({ id, fileName, size, peerName }) => {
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
        source: peerName === '手机' ? 'mobile' : 'peer',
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
    writeClipboard: (text) => {
      clipboard.writeText(text)
      toast('手机发来的文字已复制到剪贴板')
      if (store.settings.notify) notify('收到一段文字', text.slice(0, 60))
    },
    outbox: () => [...shares.values()],
  })

  await server.start(store.settings.port)
  if (server.port !== store.settings.port) {
    store.update({ port: server.port })
  }
  computeMobileUrl()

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
    await sendFiles(transfers, { id: store.selfId, name: store.settings.deviceName }, peer, paths)
  })

  ipcMain.handle('incoming:answer', (_e, id: string, accept: boolean) => {
    pendingIncoming.get(id)?.(accept)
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
    if (next.port !== before.port) {
      server.stop()
      await server.start(next.port)
      store.update({ port: server.port })
      computeMobileUrl()
    }
    if (next.downloadDir !== before.downloadDir) store.ensureDownloadDir()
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

  ipcMain.handle('share:toPhone', (_e, paths: string[]) => {
    for (const p of paths) {
      try {
        const stat = fs.statSync(p)
        if (!stat.isFile()) continue
        const id = newId()
        shares.set(id, { id, path: p, name: path.basename(p), size: stat.size })
      } catch {
        /* 跳过不可读的文件 */
      }
    }
    pushState()
    return [...shares.values()]
  })

  ipcMain.handle('share:remove', (_e, id: string) => {
    shares.delete(id)
    pushState()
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
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
  })

  app.whenReady().then(async () => {
    store = new Store()
    setupIpc()
    await startServices()
    createWindow()
    setupTray()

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
