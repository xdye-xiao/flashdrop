import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppState, IncomingRequest, PairRequest, Peer } from './shared/types'
import { TitleBar } from './components/TitleBar'
import { DevicesView } from './components/DevicesView'
import { TransfersView } from './components/TransfersView'
import { StatsView } from './components/StatsView'
import { WechatView } from './components/WechatView'
import { SettingsView } from './components/SettingsView'
import { QrPanel } from './components/QrPanel'
import { IncomingDialog } from './components/IncomingDialog'
import { PairDialog } from './components/PairDialog'
import { TargetPicker } from './components/TargetPicker'
import { IconChart, IconChat, IconDevices, IconSettings, IconTransfer } from './components/icons'

type Tab = 'devices' | 'transfers' | 'wechat' | 'stats' | 'settings'

interface Toast {
  id: number
  text: string
  kind: 'ok' | 'error'
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [tab, setTab] = useState<Tab>('devices')
  const [qrOpen, setQrOpen] = useState(false)
  const [incoming, setIncoming] = useState<IncomingRequest | null>(null)
  const [pairReq, setPairReq] = useState<PairRequest | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [dragging, setDragging] = useState(false)
  const [pendingPaths, setPendingPaths] = useState<string[] | null>(null)
  /** 传输完成时在屏幕中间砸一个漫画式的 DONE!! */
  const [burst, setBurst] = useState<{ key: number; label: string } | null>(null)
  const seenDone = useRef<Set<string>>(new Set())
  const hydrated = useRef(false)
  const burstTimer = useRef<number>(0)

  const api = window.flashdrop

  const toast = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((list) => [...list, { id, text, kind }])
    setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), 2800)
  }, [])

  useEffect(() => {
    api.getState().then(setState)
    const offs = [
      api.onState(setState),
      api.onIncoming((request) => setIncoming(request)),
      api.onPair((request) => setPairReq(request)),
      api.onToast(({ text, kind }) => toast(text, kind)),
      api.onOpenQr(() => setQrOpen(true)),
    ]
    return () => offs.forEach((off) => off())
  }, [api, toast])

  // 有新任务完成就砸一下（只在首次加载之后，避免把历史记录也砸一遍）
  useEffect(() => {
    if (!state) return
    const done = state.transfers.filter((t) => t.status === 'done')
    const fresh = done.filter((t) => !seenDone.current.has(t.id))
    done.forEach((t) => seenDone.current.add(t.id))
    if (!hydrated.current) {
      hydrated.current = true
      return
    }
    if (!fresh.length) return
    const latest = fresh[fresh.length - 1]
    setBurst({ key: Date.now(), label: latest.fileName })
    // 定时器放在 ref 里：这个 effect 每次进度刷新都会重跑，
    // 如果按常规 return 一个 cleanup，计时器会被反复取消，DONE!! 就永远不消失
    if (burstTimer.current) window.clearTimeout(burstTimer.current)
    burstTimer.current = window.setTimeout(() => {
      burstTimer.current = 0
      setBurst(null)
    }, 1600)
  }, [state])

  const sendTo = async (peer: Peer, paths: string[]) => {
    if (!paths.length) return
    setTab('transfers')
    try {
      await api.sendFiles(peer, paths)
    } catch {
      toast('发送失败，请确认对方仍在运行', 'error')
    }
  }

  const pickAndSend = async (peer?: Peer, preset?: string[], folder = false) => {
    const paths = preset ?? (folder ? await api.pickFolder() : await api.pickFiles())
    if (!paths.length) return
    if (peer) return sendTo(peer, paths)

    const peers = state?.peers ?? []
    if (peers.length === 0) {
      toast('附近还没有其他设备，可以先用手机扫码传', 'error')
      return
    }
    if (peers.length === 1) return sendTo(peers[0], paths)
    setPendingPaths(paths)
  }

  const sharePaths = async (paths: string[]) => {
    if (!paths.length) return
    await api.shareToPhone(paths)
    setQrOpen(true)
    toast(`已加入手机下载列表（${paths.length} 个文件）`)
  }

  const shareToPhone = async () => {
    const paths = await api.pickFiles()
    if (!paths.length) return
    await sharePaths(paths)
  }

  const answerIncoming = async (accept: boolean) => {
    if (!incoming) return
    await api.answerIncoming(incoming.id, accept)
    if (!accept) toast('已拒绝这次传输')
    setIncoming(null)
  }

  const answerPair = async (accept: boolean) => {
    if (!pairReq) return
    await api.answerPair(pairReq.id, accept)
    toast(accept ? `${pairReq.deviceName} 已绑定` : '已拒绝这次接入', accept ? 'ok' : 'error')
    setPairReq(null)
  }

  const activeCount =
    state?.transfers.filter((t) => t.status === 'active' || t.status === 'waiting').length || 0

  if (!state) {
    return (
      <div className="app">
        <TitleBar />
        <div style={{ flex: 1, display: 'grid', placeItems: 'center', color: '#9aa4b8', fontSize: 13 }}>
          正在启动局域网服务…
        </div>
      </div>
    )
  }

  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault()
        if (!dragging) setDragging(true)
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const paths = Array.from(e.dataTransfer.files)
          .map((file) => api.pathForFile(file))
          .filter(Boolean)
        if (!paths.length) return
        if ((state?.peers.length ?? 0) === 0) sharePaths(paths)
        else pickAndSend(undefined, paths)
      }}
    >
      <TitleBar subtitle={`${state.self.ip}:${state.self.port} · ${activeCount ? `传输中 ${activeCount}` : '待命中'}`} />

      <div className="shell">
        <nav className="rail">
          <button className={`rail-item${tab === 'devices' ? ' active' : ''}`} onClick={() => setTab('devices')}>
            <IconDevices size={20} />
            <span>设备</span>
          </button>
          <button
            className={`rail-item${tab === 'transfers' ? ' active' : ''}`}
            onClick={() => setTab('transfers')}
          >
            <IconTransfer size={20} />
            <span>传输</span>
            {activeCount > 0 && <span className="rail-badge">{activeCount}</span>}
          </button>
          <button className={`rail-item${tab === 'wechat' ? ' active' : ''}`} onClick={() => setTab('wechat')}>
            <IconChat size={20} />
            <span>微信</span>
          </button>
          <button className={`rail-item${tab === 'stats' ? ' active' : ''}`} onClick={() => setTab('stats')}>
            <IconChart size={20} />
            <span>统计</span>
          </button>
          <button
            className={`rail-item${tab === 'settings' ? ' active' : ''}`}
            onClick={() => setTab('settings')}
          >
            <IconSettings size={19} />
            <span>设置</span>
          </button>
          <div className="rail-foot">
            v1.8.0
            <br />
            本机直连
          </div>
        </nav>

        <main className="main">
          {tab === 'devices' && (
            <DevicesView
              state={state}
              dragging={dragging}
              onOpenQr={() => setQrOpen(true)}
              onPickFiles={pickAndSend}
              onPickFolder={(peer) => pickAndSend(peer, undefined, true)}
              onSendTo={sendTo}
              onShareToPhone={shareToPhone}
            />
          )}
          {tab === 'transfers' && (
            <TransfersView
              transfers={state.transfers}
              onCancel={(id) => api.cancelTransfer(id)}
              onRetry={(id) => api.retryTransfer(id)}
              onClear={() => api.clearTransfers()}
              onReveal={(path) => api.revealFile(path)}
            />
          )}
          {tab === 'wechat' && (
            <WechatView
              onShareToPhone={(paths) => sharePaths(paths)}
              onReveal={(path) => api.revealFile(path)}
              onToast={toast}
            />
          )}
          {tab === 'stats' && <StatsView state={state} onClear={() => api.clearHistory()} />}
          {tab === 'settings' && (
            <SettingsView
              settings={state.settings}
              port={state.self.port}
              mobileUrl={state.mobileUrl}
              onUpdate={(patch) => api.updateSettings(patch)}
              onPickDir={async () => {
                const dir = await api.pickDownloadDir()
                if (dir) api.updateSettings({ downloadDir: dir })
              }}
              onCopy={(text) => {
                api.copyText(text)
                toast('已复制到剪贴板')
              }}
            />
          )}
        </main>
      </div>

      {qrOpen && (
        <QrPanel
          state={state}
          onClose={() => setQrOpen(false)}
          onCopy={(text) => {
            api.copyText(text)
            toast('地址已复制')
          }}
          onRemoveShare={(id) => api.removeShare(id)}
          onRefreshPair={async () => {
            await api.refreshPair()
            toast('已换一组配对码，旧码立即失效')
          }}
          onRevoke={(id) => api.revokePaired(id)}
          onPermission={(id, patch) => api.setPairedPermission(id, patch)}
        />
      )}

      {incoming && <IncomingDialog request={incoming} onAnswer={answerIncoming} />}
      {pairReq && <PairDialog request={pairReq} onAnswer={answerPair} />}

      {pendingPaths && (
        <TargetPicker
          peers={state.peers}
          count={pendingPaths.length}
          onPick={(peer) => {
            const paths = pendingPaths
            setPendingPaths(null)
            sendTo(peer, paths)
          }}
          onCancel={() => setPendingPaths(null)}
        />
      )}

      {burst && (
        <div className="done-burst" key={burst.key} aria-hidden="true">
          <span className="done-burst-lines" />
          <b>DONE!!</b>
          <i>{burst.label}</i>
        </div>
      )}

      <div className="toasts">
        {toasts.map((item) => (
          <div key={item.id} className={`toast${item.kind === 'error' ? ' error' : ''}`}>
            {item.text}
          </div>
        ))}
      </div>
    </div>
  )
}
