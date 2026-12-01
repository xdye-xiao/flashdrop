import { useEffect, useMemo, useState } from 'react'
import type { WechatFile, WechatScanResult } from '../../electron/wechat'
import { formatSize } from '../lib/format'
import { IconChat, IconFolder, IconPhone, IconRefresh } from './icons'

interface Props {
  /** 把选中的文件加入手机分享区，然后由 App 弹出二维码面板 */
  onShareToPhone: (paths: string[]) => void
  onReveal: (path: string) => void
  onToast: (text: string, kind?: 'ok' | 'error') => void
}

const SPANS = [
  { days: 7, label: '近 7 天' },
  { days: 30, label: '近 30 天' },
  { days: 90, label: '近 90 天' },
]

function dayLabel(timestamp: number): string {
  const date = new Date(timestamp)
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  const pad = (n: number) => String(n).padStart(2, '0')
  if (sameDay) return `今天 ${pad(date.getHours())}:${pad(date.getMinutes())}`
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function WechatView({ onShareToPhone, onReveal, onToast }: Props) {
  const [days, setDays] = useState(30)
  const [data, setData] = useState<WechatScanResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [picked, setPicked] = useState<Set<string>>(new Set())

  const scan = async (span: number) => {
    setLoading(true)
    try {
      const result = await window.flashdrop.scanWechat(span)
      setData(result)
    } catch {
      onToast('扫描微信文件失败', 'error')
    }
    setLoading(false)
  }

  useEffect(() => {
    scan(days)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days])

  const files = data?.files ?? []
  const pickedFiles = useMemo(() => files.filter((file) => picked.has(file.path)), [files, picked])
  const pickedSize = pickedFiles.reduce((sum, file) => sum + file.size, 0)

  const toggle = (file: WechatFile) => {
    setPicked((current) => {
      const next = new Set(current)
      if (next.has(file.path)) next.delete(file.path)
      else next.add(file.path)
      return next
    })
  }

  const allPicked = files.length > 0 && pickedFiles.length === files.length

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">微信文件</h1>
          <p className="page-sub">
            微信在电脑上已经收下来的文件，勾一下就能直接甩到手机，不经微信、不压缩
          </p>
        </div>
        <button className="mini-btn" onClick={() => scan(days)} disabled={loading}>
          <IconRefresh size={13} /> {loading ? '扫描中…' : '重新扫描'}
        </button>
      </div>

      <div className="wx-bar">
        <div className="wx-spans">
          {SPANS.map((span) => (
            <button
              key={span.days}
              className={`wx-span${days === span.days ? ' on' : ''}`}
              onClick={() => setDays(span.days)}
            >
              {span.label}
            </button>
          ))}
        </div>
        <div className="wx-count">
          {files.length} 个文件
          {data?.skipped ? `（另有 ${data.skipped} 个更早的被跳过）` : ''}
        </div>
      </div>

      {files.length > 0 && (
        <div className="wx-tools">
          <button
            className="mini-btn"
            onClick={() =>
              setPicked(allPicked ? new Set() : new Set(files.map((file) => file.path)))
            }
          >
            {allPicked ? '取消全选' : '全选'}
          </button>
          <span className="wx-picked">
            已选 {pickedFiles.length} 个 · {formatSize(pickedSize)}
          </span>
          <button
            className="mini-btn primary"
            disabled={!pickedFiles.length}
            onClick={() => {
              onShareToPhone(pickedFiles.map((file) => file.path))
              setPicked(new Set())
            }}
          >
            <IconPhone size={13} /> 发到手机
          </button>
        </div>
      )}

      {loading && !files.length && (
        <div className="empty-state">
          <div className="empty-icon">
            <IconChat size={24} />
          </div>
          <h4>正在扫微信的文件目录…</h4>
          <p>只读磁盘上已经下载好的文件，不会读取聊天记录</p>
        </div>
      )}

      {!loading && !files.length && (
        <div className="empty-state">
          <div className="empty-icon">
            <IconChat size={24} />
          </div>
          <h4>没有找到微信收下来的文件</h4>
          <p>
            可能微信装在别的位置，或者这个时间段你没在微信里收过文件。
            <br />
            想确认路径的话：微信 → 设置 → 文件管理，看「文件管理」那一栏。
          </p>
          <button
            className="mini-btn"
            style={{ marginTop: 12 }}
            onClick={async () => {
              const dir = await window.flashdrop.pickWechatDir()
              if (dir) {
                onToast('已记录微信目录，正在重新扫描')
                scan(days)
              }
            }}
          >
            <IconFolder size={13} /> 手动指定目录
          </button>
        </div>
      )}

      {files.length > 0 && (
        <div className="wx-list">
          {files.map((file) => (
            <div
              key={file.path}
              className={`wx-row${picked.has(file.path) ? ' on' : ''}`}
              onClick={() => toggle(file)}
              onDoubleClick={() => onReveal(file.path)}
              title={file.path}
            >
              <span className={`wx-check${picked.has(file.path) ? ' on' : ''}`} aria-hidden />
              <div className="wx-main">
                <div className="wx-name">{file.name}</div>
                <div className="wx-meta">
                  {formatSize(file.size)} · {dayLabel(file.mtime)}
                  {file.source === 'wx3' ? ' · 微信 3.x' : file.source === 'wx4' ? ' · 微信 4.x' : ''}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="wx-foot">
        <IconFolder size={13} />
        {data?.roots.length
          ? `扫描目录：${data.roots.map((root) => root.dir).join('  ·  ')}`
          : '没有探测到微信目录，可手动指定'}
      </div>
    </>
  )
}
