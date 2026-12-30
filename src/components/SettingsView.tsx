import { useEffect, useState } from 'react'
import type { Settings, TailscaleProbe } from '../shared/types'
import { IconCopy, IconFolder } from './icons'

interface Props {
  settings: Settings
  port: number
  mobileUrl: string
  onUpdate: (patch: Partial<Settings>) => void
  onPickDir: () => void
  onCopy: (text: string) => void
}

function Switch({ on, onChange }: { on: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      className={`switch${on ? ' on' : ''}`}
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
    >
      <i />
    </button>
  )
}

export function SettingsView({ settings, port, mobileUrl, onUpdate, onPickDir, onCopy }: Props) {
  const [name, setName] = useState(settings.deviceName)
  const [remote, setRemote] = useState(settings.remoteUrl)
  const [probe, setProbe] = useState<TailscaleProbe | null>(null)

  useEffect(() => {
    setName(settings.deviceName)
  }, [settings.deviceName])

  useEffect(() => {
    setRemote(settings.remoteUrl)
  }, [settings.remoteUrl])

  const refreshProbe = () => {
    window.flashdrop
      .probeTailscale()
      .then(setProbe)
      .catch(() => setProbe(null))
  }

  useEffect(() => {
    refreshProbe()
  }, [])

  const commitRemote = () => {
    const next = remote.trim()
    if (next === settings.remoteUrl) return
    onUpdate({ remoteUrl: next })
  }

  const effectiveUrl = (mobileUrl || '').split('?')[0]

  const commitName = () => {
    const next = name.trim()
    if (!next || next === settings.deviceName) {
      setName(settings.deviceName)
      return
    }
    onUpdate({ deviceName: next })
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">设置</h1>
          <p className="page-sub">修改后立即生效，不需要重启</p>
        </div>
      </div>

      <div className="settings-card">
        <div className="field">
          <div className="field-main">
            <div className="field-label">设备名称</div>
            <div className="field-hint">其他电脑和手机上看到的就是这个名字</div>
          </div>
          <input
            className="input"
            value={name}
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
          />
        </div>

        <div className="field">
          <div className="field-main">
            <div className="field-label">接收文件保存位置</div>
            <div className="field-hint" style={{ wordBreak: 'break-all' }}>
              {settings.downloadDir}
            </div>
          </div>
          <button className="mini-btn" onClick={onPickDir}>
            更改
          </button>
          <button className="mini-btn" onClick={() => window.flashdrop.openFolder(settings.downloadDir)}>
            <IconFolder size={12} /> 打开
          </button>
        </div>

        <div className="field">
          <div className="field-main">
            <div className="field-label">自动接收文件</div>
            <div className="field-hint">开启后不再逐个弹窗确认，适合自己的多台设备之间互传</div>
          </div>
          <Switch on={settings.autoAccept} onChange={(v) => onUpdate({ autoAccept: v })} />
        </div>

        <div className="field">
          <div className="field-main">
            <div className="field-label">允许手机访问</div>
            <div className="field-hint">关闭后手机扫码页将不能上传文件，电脑之间的互传不受影响</div>
          </div>
          <Switch on={settings.allowMobile} onChange={(v) => onUpdate({ allowMobile: v })} />
        </div>

        <div className="field">
          <div className="field-main">
            <div className="field-label">必须绑定后才能访问</div>
            <div className="field-hint">
              开启后，手机必须在电脑上点过「允许接入」才能传文件；关闭则同一 WiFi 下任何人打开网页都能传。
              <b style={{ color: '#c2410c' }}> 关掉等于把电脑开放给整个局域网。</b>
            </div>
          </div>
          <Switch on={settings.requirePairing} onChange={(v) => onUpdate({ requirePairing: v })} />
        </div>

        <div className="field">
          <div className="field-main">
            <div className="field-label">桌面通知</div>
            <div className="field-hint">收到文件或文字时在右下角弹出系统通知</div>
          </div>
          <Switch on={settings.notify} onChange={(v) => onUpdate({ notify: v })} />
        </div>

        <div className="field">
          <div className="field-main">
            <div className="field-label">微信文件目录</div>
            <div className="field-hint" style={{ wordBreak: 'break-all' }}>
              {settings.wechatDir || '自动探测（Documents\\xwechat_files 与 WeChat Files）'}
            </div>
          </div>
          <button
            className="mini-btn"
            onClick={async () => {
              const dir = await window.flashdrop.pickWechatDir()
              if (dir) onUpdate({})
            }}
          >
            更改
          </button>
        </div>

        <div className="field">
          <div className="field-main">
            <div className="field-label">资源管理器右键菜单</div>
            <div className="field-hint">
              在文件上右键多一项「用闪传发送到手机」。Windows 11 需要点「显示更多选项」才看得到，这是系统策略。
            </div>
          </div>
          <Switch on={settings.shellMenu} onChange={(v) => onUpdate({ shellMenu: v })} />
        </div>

        <div className="field">
          <div className="field-main">
            <div className="field-label">电脑之间加密传输</div>
            <div className="field-hint">
              每次传输临时协商 X25519 密钥，内容按 256KB 分块用 AES-256-GCM 加密；两端都关掉才会退回明文，手机端目前不加密。
            </div>
          </div>
          <Switch on={settings.encryptPeer} onChange={(v) => onUpdate({ encryptPeer: v })} />
        </div>

        <div className="field">
          <div className="field-main">
            <div className="field-label">出站限速</div>
            <div className="field-hint">限制这台电脑往外发文件的速度，避免把整个宿舍的网占满</div>
          </div>
          <select
            className="input"
            style={{ width: 132 }}
            value={settings.speedLimit}
            onChange={(e) => onUpdate({ speedLimit: Number(e.target.value) })}
          >
            <option value={0}>不限速</option>
            <option value={1024}>1 MB/s</option>
            <option value={5120}>5 MB/s</option>
            <option value={10240}>10 MB/s</option>
            <option value={51200}>50 MB/s</option>
          </select>
        </div>
        <div className="field">
          <div className="field-main">
            <div className="field-label">本机卡片主题图</div>
            <div className="field-hint">
              挑一张自己的图（海报、角色图、照片都行）垫在「附近设备」顶部那块黑红面板里。
              图片只压到 1280 宽存在本机，不会上传。
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            <button
              className="mini-btn"
              onClick={async () => {
                const url = await window.flashdrop.pickThemePhoto()
                if (url) onUpdate({})
              }}
            >
              {settings.themePhotoPath ? '换一张' : '选图'}
            </button>
            {settings.themePhotoPath && (
              <button
                className="mini-btn"
                onClick={async () => {
                  await window.flashdrop.clearThemePhoto()
                  onUpdate({})
                }}
              >
                用内置
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="settings-card">
        <div className="field">
          <div className="field-main">
            <div className="field-label">远程访问 · Tailscale</div>
            <div className="field-hint">
              想隔着城市传文件就靠它。电脑和手机各装一个 Tailscale 并登录同一账号，这里填电脑的
              Tailscale 地址，二维码和手机链接就会改用它。留空则仍然用局域网地址，只有同一 WiFi 下能连。
            </div>
          </div>
          <span className={`ts-badge${probe?.active ? ' on' : probe?.installed ? ' warn' : ''}`}>
            {probe === null
              ? '检测中…'
              : probe.active
                ? `已连接 · ${probe.ip}`
                : probe.installed
                  ? '已安装 · 未启用'
                  : '未检测到'}
          </span>
        </div>

        <div className="field">
          <div className="field-main">
            <div className="field-label">远程地址</div>
            <div className="field-hint">
              可以填 <b>100.x.y.z</b>、<b>机器名.tailnet.ts.net</b> 或自己的域名，协议可省略。
              当前二维码实际指向：
              <span className="ts-effective">{effectiveUrl || '—'}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0, alignItems: 'center' }}>
            <input
              className="input"
              style={{ width: 200 }}
              placeholder="留空 = 局域网地址"
              value={remote}
              onChange={(e) => setRemote(e.target.value)}
              onBlur={commitRemote}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              }}
            />
            {probe?.active && (
              <button
                className="mini-btn"
                onClick={() => {
                  const v = `http://${probe.ip}:${port}`
                  setRemote(v)
                  onUpdate({ remoteUrl: v })
                }}
              >
                填入本机
              </button>
            )}
            {settings.remoteUrl && (
              <button
                className="mini-btn"
                onClick={() => {
                  setRemote('')
                  onUpdate({ remoteUrl: '' })
                }}
              >
                清空
              </button>
            )}
          </div>
        </div>

        <div className="field">
          <div className="field-main">
            <div className="field-label">手机端也要装 Tailscale</div>
            <div className="field-hint">
              这个地址是私有网络里的地址，手机没登录同一个账号就打不开。手机装好后打开一次、确认已连接，再扫电脑上的二维码。
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            <button className="mini-btn" onClick={() => window.flashdrop.openTailscaleDownload()}>
              下载 Tailscale
            </button>
            <button className="mini-btn" onClick={refreshProbe}>
              重新检测
            </button>
          </div>
        </div>
      </div>

      <div className="settings-card">
        <div className="field">
          <div className="field-main">
            <div className="field-label">服务端口</div>
            <div className="field-hint">
              手机通过 http://本机IP:{port} 访问。若被占用会自动顺延，首次运行请在 Windows
              防火墙弹窗中点「允许访问」。
            </div>
          </div>
          <span style={{ fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{port}</span>
        </div>
        <div className="field">
          <div className="field-main">
            <div className="field-label">局域网发现端口</div>
            <div className="field-hint">UDP 48899，用于自动发现同网段的其他闪传设备</div>
          </div>
          <span style={{ fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
            {settings.discoveryPort}
          </span>
        </div>
      </div>

      <div className="settings-card">
        <div className="field">
          <div className="field-main">
            <div className="field-label">闪传 FlashDrop 1.8.0</div>
            <div className="field-hint">
              Electron + React + TypeScript ｜ UDP 自动发现 ｜ HTTP 点对点直传 ｜ 断点续传 ｜ 设备绑定 ｜ 目录传输 ｜ 秒传 ｜ 端到端加密 ｜ 能量条
            </div>
          </div>
          <button className="mini-btn" onClick={() => onCopy(`http://${'127.0.0.1'}:${port}/`)}>
            <IconCopy size={12} /> 复制地址
          </button>
        </div>
      </div>
    </>
  )
}
