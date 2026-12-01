import { useEffect, useState } from 'react'
import type { PairRequest } from '../shared/types'
import { IconPhone, IconShield } from './icons'

interface Props {
  request: PairRequest
  onAnswer: (accept: boolean) => void
}

const PLATFORM_LABEL: Record<string, string> = {
  ios: 'iPhone / iPad',
  android: 'Android 手机',
  desktop: '桌面浏览器',
  mobile: '手机',
}

/**
 * 有手机请求接入时的授权弹窗。
 * 这一屏是整个绑定体系的信任锚点——没点「允许」，那台手机什么也做不了。
 */
export function PairDialog({ request, onAnswer }: Props) {
  const [left, setLeft] = useState(60)

  useEffect(() => {
    setLeft(60)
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

  return (
    <div className="modal-mask">
      <div className="modal">
        <div className="modal-head">
          <h3>
            <IconShield size={15} /> 有设备请求连接到这台电脑
          </h3>
          <span style={{ fontSize: 11.5, color: '#9aa4b8' }}>{left}s 后自动拒绝</span>
        </div>

        <div className="modal-body">
          <div className="incoming-from">
            <div className="incoming-avatar">
              <IconPhone size={17} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{request.deviceName}</div>
              <div style={{ fontSize: 11.5, color: '#818b9f', marginTop: 2 }}>
                {PLATFORM_LABEL[request.platform] || '手机浏览器'} · {request.ip}
              </div>
            </div>
          </div>

          <div className="pair-verify">
            <div className="pair-verify-label">请核对手机屏幕上显示的配对码</div>
            <div className="pair-verify-code">{request.code}</div>
            <div className="pair-verify-hint">
              两边数字一致才点允许。允许后这台手机就能往你电脑传文件、取走你分享的文件。
            </div>
          </div>
        </div>

        <div className="modal-actions">
          <button className="btn" onClick={() => onAnswer(false)}>
            拒绝
          </button>
          <button className="btn primary" onClick={() => onAnswer(true)}>
            允许接入
          </button>
        </div>
      </div>
    </div>
  )
}
