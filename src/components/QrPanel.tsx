import type { AppState } from '../shared/types'
import { formatSize } from '../lib/format'
import { IconCopy, IconPhone } from './icons'

interface Props {
  state: AppState
  onClose: () => void
  onCopy: (text: string) => void
  onRemoveShare: (id: string) => void
}

export function QrPanel({ state, onClose, onCopy, onRemoveShare }: Props) {
  return (
    <div className="modal-mask" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>
            <IconPhone size={15} /> 用手机扫码传文件
          </h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="modal-body">
          <div className="qr-frame">
            {state.qr ? <img src={state.qr} alt="手机访问二维码" /> : <div style={{ height: 196 }} />}
          </div>
          <div className="qr-url">
            <span>{state.mobileUrl}</span>
            <button
              className="modal-close"
              title="复制地址"
              onClick={() => onCopy(state.mobileUrl)}
              style={{ width: 24, height: 24 }}
            >
              <IconCopy size={13} />
            </button>
          </div>

          <ol className="steps">
            <li>手机和电脑连同一个 Wi-Fi</li>
            <li>用相机或微信扫上面的二维码</li>
            <li>网页里选文件，直接就传到电脑了</li>
          </ol>

          {state.shares.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#48526b',
                  marginBottom: 7,
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>已分享给手机（{state.shares.length}）</span>
                <span style={{ fontWeight: 400, color: '#9aa4b8' }}>手机上点「下载」即可取走</span>
              </div>
              <div className="file-preview">
                {state.shares.map((file) => (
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
        </div>

        <div className="modal-actions">
          <button className="btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}
