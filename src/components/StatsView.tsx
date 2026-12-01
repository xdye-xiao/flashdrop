import type { AppState } from '../shared/types'
import { formatSize } from '../lib/format'
import { IconChart, IconTrash } from './icons'

interface Props {
  state: AppState
  onClear: () => void
}

function speedText(bytesPerSec: number): string {
  if (!bytesPerSec) return '—'
  return `${formatSize(bytesPerSec)}/s`
}

export function StatsView({ state, onClear }: Props) {
  const stats = state.stats
  const maxDayBytes = Math.max(1, ...stats.byDay.map((d) => d.bytes))
  const totalKindBytes = Math.max(1, stats.byKind.reduce((sum, k) => sum + k.bytes, 0))

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">传输统计</h1>
          <p className="page-sub">数据来自本地历史记录，只存在这台电脑上，不会上传</p>
        </div>
        <button className="ghost-btn on-light" onClick={onClear}>
          <IconTrash size={13} /> 清空历史
        </button>
      </div>

      <div className="kpi-grid">
        <div className="kpi">
          <span className="kpi-label">累计传输</span>
          <b className="kpi-value">{formatSize(stats.totalBytes)}</b>
          <span className="kpi-foot">{stats.totalCount} 个文件</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">今日传输</span>
          <b className="kpi-value">{formatSize(stats.todayBytes)}</b>
          <span className="kpi-foot">{stats.todayCount} 个文件</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">成功率</span>
          <b className="kpi-value">{stats.successRate}%</b>
          <span className="kpi-foot">
            发出 {formatSize(stats.sentBytes)} · 收到 {formatSize(stats.receivedBytes)}
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-label">平均速度</span>
          <b className="kpi-value">{speedText(stats.avgSpeed)}</b>
          <span className="kpi-foot">按完成时间计算</span>
        </div>
      </div>

      <div className="two-col">
        <section className="panel">
          <div className="panel-head">
            <span className="section-title">
              <IconChart size={14} /> 近 7 天流量
            </span>
            <span className="panel-note">按完成时间归日</span>
          </div>
          <div className="day-chart">
            {stats.byDay.map((d) => (
              <div className="day-col" key={d.day}>
                <div className="day-value">{d.bytes ? formatSize(d.bytes) : ''}</div>
                <div className="day-track">
                  <div
                    className="day-fill"
                    style={{ height: `${Math.max(d.bytes ? 6 : 2, (d.bytes / maxDayBytes) * 100)}%` }}
                    title={`${d.day}：${formatSize(d.bytes)}，${d.count} 个文件`}
                  />
                </div>
                <div className="day-label">{d.day}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <span className="section-title">文件类型分布</span>
          </div>
          {stats.byKind.length === 0 ? (
            <div className="empty-state" style={{ padding: '26px 0' }}>
              <p>还没有传输记录</p>
            </div>
          ) : (
            <div className="kind-list">
              {stats.byKind.map((k) => (
                <div className="kind-row" key={k.kind}>
                  <span className="kind-name">{k.kind}</span>
                  <div className="kind-track">
                    <div className="kind-fill" style={{ width: `${(k.bytes / totalKindBytes) * 100}%` }} />
                  </div>
                  <span className="kind-num">
                    {formatSize(k.bytes)} · {k.count}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head">
          <span className="section-title">最大的几个文件</span>
        </div>
        {stats.topFiles.length === 0 ? (
          <div className="empty-state" style={{ padding: '20px 0' }}>
            <p>还没有完成过传输</p>
          </div>
        ) : (
          <div className="top-list">
            {stats.topFiles.map((file, index) => (
              <div className="top-row" key={file.id}>
                <span className="top-rank">{index + 1}</span>
                <span className="top-name" title={file.fileName}>
                  {file.fileName}
                </span>
                <span className="top-peer">{file.peerName}</span>
                <span className="top-size">{formatSize(file.size)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
