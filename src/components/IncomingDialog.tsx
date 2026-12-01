import { useEffect, useState } from 'react'
import type { IncomingRequest } from '../shared/types'
import { formatSize } from '../lib/format'
import { IconDownload } from './icons'

interface Props {
  request: IncomingRequest
  onAnswer: (accept: boolean) => void
}

export function IncomingDialog({ request, onAnswer }: Props) {
  const [left, setLeft] = useState(30)

  useEffect(() => {
    setLeft(30)
    const timer = setInterval(() => {
      setLeft((v) => {
        if (v <= 1) {
          clearInterval(timer)
          return 0
        }
        return v - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [request.id])

  const total = request.files.reduce((sum, f) => sum + f.size, 0)

  return (
    <div className="modal-mask">
      <div className="modal">
        <div className="modal-head">
          <h3>收到文件传输请求</h3>
          <span style={{ fontSize: 11.5, color: '#9aa4b8' }}>{left}s 后自动拒绝</span>
        </div>

        <div className="modal-body">
          <div className="incoming-from">
            <div className="incoming-avatar">
              <IconDownload size={17} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{request.fromName}</div>
              <div style={{ fontSize: 11.5, color: '#818b9f', marginTop: 2 }}>
                {request.fromIp} · {request.files.length} 个文件 · 共 {formatSize(total)}
              </div>
            </div>
          </div>

          <div className="file-preview">
            {request.files.slice(0, 6).map((file, index) => (
              <div className="file-line" key={`${file.name}-${index}`}>
                <span title={file.name}>{file.name}</span>
                <em>{formatSize(file.size)}</em>
              </div>
            ))}
            {request.files.length > 6 && (
              <div className="file-line" style={{ color: '#818b9f' }}>
                <span>还有 {request.files.length - 6} 个文件…</span>
              </div>
            )}
          </div>
        </div>

        <div className="modal-actions">
          <button className="btn" onClick={() => onAnswer(false)}>
            拒绝
          </button>
          <button className="btn primary" onClick={() => onAnswer(true)}>
            接收文件
          </button>
        </div>
      </div>
    </div>
  )
}
