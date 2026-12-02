import { useEffect, useState } from 'react'
import type { AppState, Peer } from '../shared/types'
import { GloryEmblem } from './GloryEmblem'
import { IconBolt, IconDevices, IconFolder, IconPhone, IconPlus, IconSend, IconUpload } from './icons'

interface Props {
  state: AppState
  onOpenQr: () => void
  onPickFiles: (peer?: Peer, presetPaths?: string[]) => void
  onPickFolder: (peer?: Peer) => void
  onSendTo: (peer: Peer, paths: string[]) => void
  onShareToPhone: () => void
  dragging: boolean
}

export function DevicesView({ state, onOpenQr, onPickFiles, onPickFolder, onSendTo, onShareToPhone, dragging }: Props) {
  const [hoverPeer, setHoverPeer] = useState<string | null>(null)
  const [themeImg, setThemeImg] = useState('')

  // 主题图不进 state 快照（快照每个分片都会推送），单独取一次放本地
  useEffect(() => {
    let alive = true
    if (!state.settings.themePhotoPath) {
      setThemeImg('')
      return
    }
    window.flashdrop
      .themeImage()
      .then((url) => {
        if (alive) setThemeImg(url || '')
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [state.settings.themePhotoPath])

  const handleDrop = (event: React.DragEvent, peer: Peer) => {
    event.preventDefault()
    event.stopPropagation()
    const paths = Array.from(event.dataTransfer.files)
      .map((file) => window.flashdrop.pathForFile(file))
      .filter(Boolean)
    if (paths.length) onSendTo(peer, paths)
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">附近设备</h1>
          <p className="page-sub">同一 Wi-Fi 下的电脑会自动出现，把文件拖到卡片上即可发送</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="mini-btn" onClick={() => onPickFolder()}>
            ＋ 文件夹
          </button>
          <button className="mini-btn" onClick={() => onPickFiles()}>
            ＋ 选择文件发送
          </button>
        </div>
      </div>

      <div className="self-card glory-panel">
        {/* 用户自选的主题图（可选），垫在最底层，用红调压住 */}
        {themeImg && (
          <span className="self-photo" style={{ backgroundImage: `url("${themeImg}")` }} aria-hidden="true" />
        )}
        {/* 伞骨放射 + 速度线 + 网点 + 斜切 + CRT 扫描线，全 CSS/SVG 生成 */}
        <span className="glory-fan" aria-hidden="true" />
        <span className="manga-speed" aria-hidden="true" />
        <span className="manga-dots" aria-hidden="true" />
        <span className="manga-slash" aria-hidden="true" />
        <span className="manga-blade" aria-hidden="true" />
        <span className="glory-scan" aria-hidden="true" />
        <i className="glory-corner tl" aria-hidden="true" />
        <i className="glory-corner tr" aria-hidden="true" />
        <i className="glory-corner bl" aria-hidden="true" />
        <i className="glory-corner br" aria-hidden="true" />

        <div className="self-main">
          <div className="self-tag">GLORY TERMINAL · 本机终端</div>
          <div className="self-name">{state.settings.deviceName}</div>
          <span className="self-underline" aria-hidden="true" />
          <div className="self-meta">
            <span>{state.self.ip}</span>
            <span>端口 {state.self.port}</span>
            <span className="self-live">
              <i />
              正在接收
            </span>
          </div>
          <div className="self-strip" aria-hidden="true">
            CH-01 <b>//</b> DIRECT LINK <b>//</b> AES-256-GCM <b>//</b> NO CLOUD
          </div>
        </div>

        <div className="self-emblem">
          <GloryEmblem size={116} />
          <b>千机 · 十二态</b>
        </div>

        <div className="self-actions">
          <button className="ghost-btn" onClick={onOpenQr}>
            <IconPhone size={15} /> 手机扫码
          </button>
          <button className="ghost-btn" onClick={onShareToPhone}>
            <IconUpload size={15} /> 发送到手机
          </button>
        </div>
      </div>

      <div className="section-row">
        <div className="section-title">
          <span className="dot" />
          在线设备（{state.peers.length}）
        </div>
        <span style={{ fontSize: 11.5, color: '#9aa4b8' }}>
          {state.peers.length ? '数据只在本机与对方之间传输' : '等待其他设备加入…'}
        </span>
      </div>

      {state.peers.length > 0 ? (
        <div className="peer-grid">
          {state.peers.map((peer) => (
            <div
              key={peer.id}
              className="peer-card"
              style={hoverPeer === peer.id ? { borderColor: '#e11d2a', background: '#fdf5f5', boxShadow: '0 8px 22px rgba(225,29,42,0.14)' } : undefined}
              onDragOver={(e) => {
                e.preventDefault()
                setHoverPeer(peer.id)
              }}
              onDragLeave={() => setHoverPeer(null)}
              onDrop={(e) => {
                setHoverPeer(null)
                handleDrop(e, peer)
              }}
              onClick={() => onPickFiles(peer)}
            >
              <div className="peer-avatar">
                <IconDevices size={20} />
              </div>
              <div className="peer-info">
                <div className="peer-name">{peer.name}</div>
                <div className="peer-ip">
                  {peer.ip} · {peer.platform === 'win32' ? 'Windows' : peer.platform}
                </div>
              </div>
              <button
                className="peer-send"
                onClick={(e) => {
                  e.stopPropagation()
                  onPickFiles(peer)
                }}
              >
                发送
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-icon">
            <IconDevices size={24} />
          </div>
          <h4>还没有发现其他设备</h4>
          <p>
            在另一台电脑上同样打开闪传，两台设备连接同一网络即可互相看见。
            <br />
            如果一直搜不到，多半是 Windows 防火墙拦了广播，可以用手机扫码先传起来。
          </p>
        </div>
      )}

      <div
        className={`dropzone${dragging ? ' active' : ''}`}
        onClick={() => onPickFiles()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const paths = Array.from(e.dataTransfer.files)
            .map((file) => window.flashdrop.pathForFile(file))
            .filter(Boolean)
          if (paths.length) onPickFiles(undefined, paths)
        }}
      >
        <div className="dz-icon">{dragging ? <IconBolt size={22} /> : <IconPlus size={22} />}</div>
        <div className="dz-text">{dragging ? '松手就开始传输' : '把文件拖到这里'}</div>
        <div className="dz-hint">支持多选和文件夹（会保留目录结构）；拖到设备卡片上可直接发给指定电脑</div>
      </div>

      <div className="section-row" style={{ marginTop: 22 }}>
        <div className="section-title">
          <IconFolder size={14} /> 接收目录
        </div>
        <button
          className="mini-btn"
          style={{ padding: '5px 10px', fontSize: 11.5 }}
          onClick={() => window.flashdrop.openFolder(state.settings.downloadDir)}
        >
          打开文件夹
        </button>
      </div>
      <div
        style={{
          fontSize: 11.5,
          color: '#818b9f',
          background: '#fff',
          border: '1px solid #eaeef6',
          borderRadius: 10,
          padding: '10px 13px',
          userSelect: 'text',
        }}
      >
        {state.settings.downloadDir}
      </div>

      <div style={{ fontSize: 11.5, color: '#9aa4b8', marginTop: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
        <IconSend size={13} />
        传输全程点对点直连，不经过任何服务器，断网也能用
      </div>
    </>
  )
}
