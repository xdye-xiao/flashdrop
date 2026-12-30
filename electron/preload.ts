import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { AppState, IncomingRequest, PairedDevice, PairRequest, Peer, Settings, TailscaleProbe } from '../src/shared/types'
import type { WechatScanResult } from './wechat'

/**
 * 渲染进程唯一的能力入口。界面不直接碰 Node，
 * 所有文件系统、网络、剪贴板操作都走这里转发给主进程。
 */
const api = {
  getState: (): Promise<AppState> => ipcRenderer.invoke('state:get'),
  getQr: (): Promise<string> => ipcRenderer.invoke('qr:get'),

  pickFiles: (): Promise<string[]> => ipcRenderer.invoke('files:pick'),
  pickFolder: (): Promise<string[]> => ipcRenderer.invoke('files:pickFolder'),
  sendFiles: (peer: Peer, paths: string[]): Promise<void> =>
    ipcRenderer.invoke('send:files', peer, paths),

  answerIncoming: (id: string, accept: boolean): Promise<void> =>
    ipcRenderer.invoke('incoming:answer', id, accept),

  /* --------------------------- 绑定（配对） --------------------------- */
  answerPair: (id: string, accept: boolean): Promise<void> => ipcRenderer.invoke('pair:answer', id, accept),
  refreshPair: (): Promise<{ url: string; code: string; expiresAt: number }> => ipcRenderer.invoke('pair:refresh'),
  revokePaired: (id: string): Promise<void> => ipcRenderer.invoke('pair:revoke', id),
  setPairedPermission: (id: string, patch: Partial<Pick<PairedDevice, 'allowUpload' | 'allowDownload'>>): Promise<void> =>
    ipcRenderer.invoke('pair:permission', id, patch),
  clearHistory: (): Promise<void> => ipcRenderer.invoke('history:clear'),

  cancelTransfer: (id: string): Promise<void> => ipcRenderer.invoke('transfer:cancel', id),
  retryTransfer: (id: string): Promise<void> => ipcRenderer.invoke('transfer:retry', id),
  clearTransfers: (): Promise<void> => ipcRenderer.invoke('transfer:clear'),

  updateSettings: (patch: Partial<Settings>): Promise<Settings> =>
    ipcRenderer.invoke('settings:update', patch),
  pickDownloadDir: (): Promise<string | null> => ipcRenderer.invoke('settings:pickDir'),

  /** 探测本机 Tailscale（只读网卡与安装路径，不执行子进程） */
  probeTailscale: (): Promise<TailscaleProbe> => ipcRenderer.invoke('tailscale:probe'),
  openTailscaleDownload: (): Promise<void> => ipcRenderer.invoke('tailscale:openDownload'),

  /** 自定义主题图：挑图 / 取图（data URL）/ 清除 */
  pickThemePhoto: (): Promise<string | null> => ipcRenderer.invoke('theme:pick'),
  themeImage: (): Promise<string> => ipcRenderer.invoke('theme:image'),
  clearThemePhoto: (): Promise<string> => ipcRenderer.invoke('theme:clear'),

  shareToPhone: (paths: string[]) => ipcRenderer.invoke('share:toPhone', paths),
  removeShare: (id: string): Promise<void> => ipcRenderer.invoke('share:remove', id),

  /** 扫描微信在电脑上已经下载好的文件（只读磁盘，不碰聊天数据库） */
  scanWechat: (days: number): Promise<WechatScanResult> => ipcRenderer.invoke('wechat:scan', days),
  pickWechatDir: (): Promise<string | null> => ipcRenderer.invoke('wechat:pickDir'),

  openFolder: (target: string): Promise<void> => ipcRenderer.invoke('shell:openDir', target),
  revealFile: (target: string): Promise<void> => ipcRenderer.invoke('shell:openPath', target),
  copyText: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:write', text),

  /** 拖进窗口的 File 对象只有渲染层的引用，靠这个换成真实磁盘路径 */
  pathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },

  /** 资源管理器右键「用闪传发送到手机」拉起来时，界面要自动弹出二维码面板 */
  onOpenQr: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('qr:open', handler)
    return () => ipcRenderer.removeListener('qr:open', handler)
  },
  onState: (cb: (state: AppState) => void) => {
    const handler = (_e: unknown, state: AppState) => cb(state)
    ipcRenderer.on('state', handler)
    return () => ipcRenderer.removeListener('state', handler)
  },
  onIncoming: (cb: (req: IncomingRequest) => void) => {
    const handler = (_e: unknown, req: IncomingRequest) => cb(req)
    ipcRenderer.on('incoming', handler)
    return () => ipcRenderer.removeListener('incoming', handler)
  },
  onPair: (cb: (req: PairRequest) => void) => {
    const handler = (_e: unknown, req: PairRequest) => cb(req)
    ipcRenderer.on('pair', handler)
    return () => ipcRenderer.removeListener('pair', handler)
  },
  onToast: (cb: (payload: { text: string; kind: 'ok' | 'error' }) => void) => {
    const handler = (_e: unknown, payload: { text: string; kind: 'ok' | 'error' }) => cb(payload)
    ipcRenderer.on('toast', handler)
    return () => ipcRenderer.removeListener('toast', handler)
  },

  minimize: () => ipcRenderer.send('window:min'),
  toggleMaximize: () => ipcRenderer.send('window:max'),
  close: () => ipcRenderer.send('window:close'),
}

export type FlashDropApi = typeof api

contextBridge.exposeInMainWorld('flashdrop', api)
