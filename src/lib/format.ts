import type { TransferItem } from '../shared/types'

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB']

/** 1536 → "1.5 KB" */
export function formatSize(bytes: number): string {
  if (!bytes || bytes < 0) return '0 B'
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit++
  }
  return `${unit === 0 ? Math.round(value) : value.toFixed(value >= 100 ? 0 : 1)} ${UNITS[unit]}`
}

export function formatSpeed(bytesPerSecond: number): string {
  if (!bytesPerSecond || bytesPerSecond < 1) return '—'
  return `${formatSize(bytesPerSecond)}/s`
}

/** 根据剩余字节和当前速度估算剩余时间 */
export function formatEta(item: TransferItem): string {
  if (item.status !== 'active' || item.speed < 1024) return ''
  const seconds = Math.ceil((item.size - item.transferred) / item.speed)
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  if (seconds < 60) return `还剩 ${seconds} 秒`
  if (seconds < 3600) return `还剩 ${Math.ceil(seconds / 60)} 分钟`
  return `还剩 ${(seconds / 3600).toFixed(1)} 小时`
}

export function percent(item: TransferItem): number {
  if (!item.size) return item.status === 'done' ? 100 : 0
  return Math.min(100, Math.round((item.transferred / item.size) * 100))
}

export function shortTime(timestamp: number): string {
  const date = new Date(timestamp)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}
