import { IconClose, IconMax, IconMinus } from './icons'

export function TitleBar({ subtitle }: { subtitle?: string }) {
  const api = window.flashdrop
  return (
    <div className="titlebar">
      <div className="tb-logo">⚡</div>
      <span className="tb-title">闪传 FlashDrop</span>
      <span className="tb-sub">{subtitle || '局域网零安装互传'}</span>
      <div className="tb-spacer" />
      <div className="win-btns">
        <button className="win-btn" title="最小化" onClick={() => api.minimize()}>
          <IconMinus size={15} />
        </button>
        <button className="win-btn" title="最大化" onClick={() => api.toggleMaximize()}>
          <IconMax size={13} />
        </button>
        <button className="win-btn close" title="关闭" onClick={() => api.close()}>
          <IconClose size={15} />
        </button>
      </div>
    </div>
  )
}
