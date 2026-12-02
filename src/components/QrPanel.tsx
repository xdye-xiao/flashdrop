import { useEffect, useState } from 'react'
import type { AppState } from '../shared/types'
import { formatSize } from '../lib/format'
import { GloryEmblem } from './GloryEmblem'
import { IconBolt, IconCopy, IconLock, IconMonitor, IconPhone, IconRefresh, IconShield } from './icons'

interface Props {
  state: AppState
  onClose: () => void
  onCopy: (text: string) => void
  onRemoveShare: (id: string) => void
  onRefreshPair: () => void
  onRevoke: (id: string) => void
  onPermission: (id: string, patch: { allowUpload?: boolean; allowDownload?: boolean }) => void
}

const PLATFORM_LABEL: Record<string, string> = {
  ios: 'iOS',
  android: 'Android',
  desktop: '桌面浏览器',
  mobile: '手机',
}

function since(ts: number): string {
  const diff = Date.now() - ts
  if (diff < 60000) return '刚刚活跃'
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  return `${Math.floor(diff / 86400000)} 天前`
}

export function QrPanel({ state, onClose, onCopy, onRemoveShare, onRefreshPair, onRevoke, onPermission }: Props) {
  const [, force] = useState(0)

  // 让「刚刚活跃 / 剩余时间」这类相对时间自己走起来
  useEffect(() => {
    const timer = setInterval(() => force((v) => v + 1), 30000)
    return () => clearInterval(timer)
  }, [])

  const baseUrl = state.mobileUrl.split('?')[0]
  const sentByDesktop = state.shares.filter((f) => f.origin !== 'mobile')
  const sentByPhone = state.shares.filter((f) => f.origin === 'mobile')

  return (
    <div className="modal-mask" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>
            <IconPhone size={15} /> 绑定手机
          </h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="modal-body">
          {/* 链路可视化：左电脑、右手机，中间是走着的「数据包」 */}
          <div className="qr-hero">
            <div className="qr-hero-grid" aria-hidden="true" />
            <div className="qr-hero-glow" aria-hidden="true" />

            <div className="qr-hero-top">
              <span className="qr-pill">
                <i className="live-dot" />
                局域网直连 · {state.paired.length ? '通道已建立' : '等待接入'}
              </span>
              <span className="qr-hero-host">{state.mobileUrl.replace(/^https?:\/\//, '').split('?')[0]}</span>
            </div>

            <div className="qr-link">
              <div className="qr-node">
                <IconMonitor size={15} />
                <span>这台电脑</span>
              </div>

              <div className="qr-wire" aria-hidden="true">
                <span className="wire-line" />
                <span className="wire-pack p1" />
                <span className="wire-pack p2" />
                <span className="wire-pack p3" />
              </div>

              <div className={`qr-node${state.paired.length ? '' : ' ghost'}`}>
                <IconPhone size={15} />
                <span>{state.paired.length ? `${state.paired.length} 台已接入` : '等待手机'}</span>
              </div>
            </div>

            <div className="qr-hero-foot">
              <span>
                <IconBolt size={12} /> 不过服务器 · 不上传云端
              </span>
              <span>
                <IconShield size={12} /> 令牌鉴权 · 电脑间 AES-256-GCM
              </span>
            </div>
          </div>

          <div className="qr-top">
            <div className="qr-frame-wrap">
              <div className="qr-frame hud">
                <span className="hud-corner tl" aria-hidden="true" />
                <span className="hud-corner tr" aria-hidden="true" />
                <span className="hud-corner bl" aria-hidden="true" />
                <span className="hud-corner br" aria-hidden="true" />
                <span className="qr-scanband" aria-hidden="true" />
                {state.qr ? <img src={state.qr} alt="手机访问二维码" /> : <div style={{ height: 176 }} />}
              </div>
              <div className="qr-scale top" aria-hidden="true" />
              <div className="qr-scale bottom" aria-hidden="true" />
              <div className="qr-target">
                <GloryEmblem size={30} />
                <span>SCAN · TO · LINK</span>
              </div>
            </div>

            <div className="qr-side">
              <div className="pair-code-block">
                <div className="pair-code-label">配对码（扫不出码就手输这 6 位）</div>
                <div className="pair-code-row">
                  <span className="pair-code">{state.pairCode || '------'}</span>
                  <button className="mini-btn" title="换一组配对码" onClick={onRefreshPair}>
                    <IconRefresh size={13} /> 换一组
                  </button>
                </div>
              </div>

              <div className="qr-url">
                <span>{baseUrl}</span>
                <button
                  className="modal-close"
                  title="复制地址"
                  onClick={() => onCopy(baseUrl)}
                  style={{ width: 24, height: 24 }}
                >
                  <IconCopy size={13} />
                </button>
              </div>

              <ol className="steps">
                <li>手机和电脑连同一个 Wi-Fi</li>
                <li>用相机或微信扫上面的二维码</li>
                <li>电脑上点「允许接入」完成绑定</li>
              </ol>

              <button
                className="mini-btn"
                style={{ marginTop: 10, width: '100%' }}
                onClick={() => onCopy(baseUrl)}
                title="把地址粘到微信的「文件传输助手」，以后手机上点开就能传"
              >
                <IconCopy size={13} /> 复制链接，存在微信里
              </button>
              <p className="qr-hint">
                粘到微信「文件传输助手」发给自己：以后在手机上点开这条消息就能传文件，不用再扫码（配对一次即可）。
              </p>
            </div>
          </div>

          {/* ---------------- 已绑定设备 ---------------- */}
          <div className="panel-head">
            <span className="section-title">
              <IconShield size={14} /> 已绑定的手机（{state.paired.length}）
            </span>
            {state.paired.length > 0 && <span className="panel-note">解绑后该手机立刻失去全部权限</span>}
          </div>

          {state.paired.length === 0 ? (
            <div className="pair-empty">
              <IconLock size={16} />
              <span>还没有手机绑定。扫码只是打开网页，必须在这里允许一次才算真正连上。</span>
            </div>
          ) : (
            <div className="paired-list">
              {state.paired.map((device) => (
                <div className="paired-row" key={device.id}>
                  <div className="paired-avatar">
                    <IconPhone size={15} />
                  </div>
                  <div className="paired-main">
                    <div className="paired-name">
                      {device.name}
                      <span className="paired-tag">{PLATFORM_LABEL[device.platform] || device.platform}</span>
                    </div>
                    <div className="paired-meta">
                      {device.ip} · {since(device.lastSeen)}
                    </div>
                  </div>
                  <div className="paired-perms">
                    <button
                      className={`perm-chip${device.allowUpload ? ' on' : ''}`}
                      onClick={() => onPermission(device.id, { allowUpload: !device.allowUpload })}
                      title="关掉后这台手机不能往电脑传文件"
                    >
                      上传
                    </button>
                    <button
                      className={`perm-chip${device.allowDownload ? ' on' : ''}`}
                      onClick={() => onPermission(device.id, { allowDownload: !device.allowDownload })}
                      title="关掉后这台手机看不到电脑分享的文件"
                    >
                      下载
                    </button>
                  </div>
                  <button className="link-btn danger" onClick={() => onRevoke(device.id)}>
                    解绑
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* ---------------- 电脑发到手机的文件 ---------------- */}
          {sentByDesktop.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div className="panel-head">
                <span className="section-title">电脑发到手机的文件（{sentByDesktop.length}）</span>
                <span className="panel-note">手机上点「下载」即可取走</span>
              </div>
              <div className="file-preview">
                {sentByDesktop.map((file) => (
                  <div className="file-line" key={file.id}>
                    <span title={file.name}>{file.name}</span>
                    <em>
                      {formatSize(file.size)}
                      <button
                        className="modal-close"
                        style={{ width: 18, height: 18, marginLeft: 8, fontSize: 11 }}
                        onClick={() => onRemoveShare(file.id)}
                      >
                        ✕
                      </button>
                    </em>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ---------------- 手机传上来的文件 ---------------- */}
          {sentByPhone.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div className="panel-head">
                <span className="section-title">手机传上来的文件（{sentByPhone.length}）</span>
                <span className="panel-note">已存到接收目录；其他手机可下载</span>
              </div>
              <div className="file-preview">
                {sentByPhone.map((file) => (
                  <div className="file-line" key={file.id}>
                    <span title={file.name}>{file.name}</span>
                    <em>
                      {file.from ? `${file.from} · ` : ''}
                      {formatSize(file.size)}
                      <button
                        className="modal-close"
                        style={{ width: 18, height: 18, marginLeft: 8, fontSize: 11 }}
                        onClick={() => onRemoveShare(file.id)}
                      >
                        ✕
                      </button>
                    </em>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
