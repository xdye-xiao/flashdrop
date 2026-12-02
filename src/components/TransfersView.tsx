import type { TransferItem } from '../shared/types'
import { formatEta, formatSize, formatSpeed, percent, shortTime } from '../lib/format'
import { IconDownload, IconFolder, IconInbox, IconRefresh, IconTransfer, IconUpload } from './icons'

interface Props {
  transfers: TransferItem[]
  onCancel: (id: string) => void
  onRetry: (id: string) => void
  onClear: () => void
  onReveal: (path: string) => void
}

const STATUS_TEXT: Record<string, string> = {
  waiting: '等待对方接收…',
  active: '传输中',
  done: '已完成',
  failed: '失败',
  canceled: '已取消',
}

export function TransfersView({ transfers, onCancel, onRetry, onClear, onReveal }: Props) {
  const active = transfers.filter((t) => t.status === 'active' || t.status === 'waiting').length
  const finished = transfers.filter((t) => t.status !== 'active' && t.status !== 'waiting').length

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">传输记录</h1>
          <p className="page-sub">
            {active > 0 ? `${active} 个任务进行中` : '当前没有进行中的任务'}
            {finished > 0 ? ` · 共 ${transfers.length} 条记录` : ''}
          </p>
        </div>
        {finished > 0 && (
          <button className="mini-btn" onClick={onClear}>
            清空已完成
          </button>
        )}
      </div>

      {transfers.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <IconInbox size={24} />
          </div>
          <h4>还没有传输记录</h4>
          <p>发出去和收到的文件都会出现在这里，失败的任务可以一键重试续传。</p>
        </div>
      ) : (
        <div className="tlist">
          {transfers.map((item) => {
            const pct = percent(item)
            const done = item.status === 'done'
            const failed = item.status === 'failed'
            return (
              <div className="trow" key={item.id}>
                <div className={`t-dir ${item.direction}`}>
                  {item.direction === 'send' ? <IconUpload size={17} /> : <IconDownload size={17} />}
                </div>

                <div className="t-main">
                  <div className="t-top">
                    <div className="t-name" title={item.fileName}>
                      {item.fileName}
                    </div>
                    <div className="t-sub">
                      {item.direction === 'send' ? '发给' : '来自'} {item.peerName} · {formatSize(item.size)}
                      {item.source === 'mobile' && item.peerName !== '手机' ? ' · 手机' : ''}
                      {item.encrypted ? ' · 已加密' : ''}
                    </div>
                  </div>
                  <div className="t-bar">
                    <div
                      className={`t-fill${item.status === 'active' ? ' active' : ''}${done ? ' done' : ''}${
                        failed ? ' failed' : ''
                      }`}
                      style={{ width: `${failed ? 100 : pct}%` }}
                    />
                  </div>
                </div>

                <div className="t-right">
                  <div className="t-pct" style={failed ? { color: '#e5484d' } : undefined}>
                    {done ? '已完成' : failed ? '失败' : `${pct}%`}
                  </div>
                  <div className="t-speed">
                    {item.status === 'active'
                      ? `${formatSpeed(item.speed)} ${formatEta(item)}`
                      : failed
                        ? item.error || '传输失败'
                        : done
                          ? shortTime(item.endedAt || item.startedAt)
                          : STATUS_TEXT[item.status]}
                  </div>
                </div>

                <div style={{ display: 'flex', flexShrink: 0 }}>
                  {(item.status === 'active' || item.status === 'waiting') && (
                    <button className="t-btn" onClick={() => onCancel(item.id)}>
                      取消
                    </button>
                  )}
                  {failed && (
                    <button className="t-btn" onClick={() => onRetry(item.id)}>
                      <IconRefresh size={11} /> 重试
                    </button>
                  )}
                  {done && item.savedPath && (
                    <button className="t-btn" onClick={() => onReveal(item.savedPath as string)}>
                      <IconFolder size={11} /> 打开
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div
        style={{
          marginTop: 16,
          fontSize: 11.5,
          color: '#9aa4b8',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <IconTransfer size={13} />
        传输中断后点「重试」会从断点继续，不会从头再传一遍
      </div>
    </>
  )
}
