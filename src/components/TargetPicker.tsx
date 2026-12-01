import type { Peer } from '../shared/types'
import { IconDevices } from './icons'

interface Props {
  peers: Peer[]
  count: number
  onPick: (peer: Peer) => void
  onCancel: () => void
}

/** 拖进来的文件没有指定目标时，让用户挑一台设备 */
export function TargetPicker({ peers, count, onPick, onCancel }: Props) {
  return (
    <div className="modal-mask" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>发送到哪台设备？</h3>
          <button className="modal-close" onClick={onCancel}>
            ✕
          </button>
        </div>
        <div className="modal-body">
          <div style={{ fontSize: 12, color: '#818b9f', marginBottom: 10 }}>
            已选择 {count} 个文件
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {peers.map((peer) => (
              <button
                key={peer.id}
                className="peer-card"
                style={{ width: '100%', textAlign: 'left' }}
                onClick={() => onPick(peer)}
              >
                <div className="peer-avatar">
                  <IconDevices size={18} />
                </div>
                <div className="peer-info">
                  <div className="peer-name">{peer.name}</div>
                  <div className="peer-ip">{peer.ip}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onCancel}>
            取消
          </button>
        </div>
      </div>
    </div>
  )
}
