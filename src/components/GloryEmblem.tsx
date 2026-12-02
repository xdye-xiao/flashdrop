/**
 * 「千机伞」徽记 —— 全部用几何线条画出来的原创图形。
 *
 * 设计来由：《全职高手》里叶修（君莫笑 / 散人）的银武是「千机伞」，
 * 伞身可拆可组、共十二种形态。这里的十二根伞骨 = 十二形态，
 * 外圈刻度 = 荣耀式 HUD 表盘，中间的伞 + 矛尖是它最经典的两态。
 *
 * 注意：这里不描摹任何角色形象，只用「伞骨 / 表盘 / 刻度」这套
 * 通用几何语言，配色沿用叶修的印象色（红）与墨黑。属于原创图形。
 */
export function GloryEmblem({ size = 132, id = 'glory' }: { size?: number; id?: string }) {
  const ribs = Array.from({ length: 12 }, (_, i) => i * 30)

  return (
    <svg
      className="glory-emblem"
      width={size}
      height={size}
      viewBox="0 0 140 140"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-canopy`} x1="70" y1="18" x2="70" y2="70" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ff6a72" stopOpacity="0.42" />
          <stop offset="1" stopColor="#7d0b14" stopOpacity="0.18" />
        </linearGradient>
        <linearGradient id={`${id}-shaft`} x1="70" y1="20" x2="70" y2="116" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffe1e3" />
          <stop offset="0.5" stopColor="#ff5a63" />
          <stop offset="1" stopColor="#ff9aa0" />
        </linearGradient>
        <radialGradient id={`${id}-core`} cx="0.5" cy="0.5" r="0.5">
          <stop stopColor="#ff3b46" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ff3b46" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* 核心光晕 */}
      <circle cx="70" cy="63" r="34" fill={`url(#${id}-core)`} opacity="0.5" />

      {/* 外圈刻度：十二等分，正方位四个加长 */}
      <g className="ge-ticks">
        {ribs.map((deg, i) => (
          <line
            key={deg}
            x1="70"
            y1={i % 3 === 0 ? 3 : 6}
            x2="70"
            y2={i % 3 === 0 ? 13 : 10}
            stroke={i % 3 === 0 ? '#ff8b92' : '#ff5a63'}
            strokeWidth={i % 3 === 0 ? 1.6 : 1}
            strokeLinecap="round"
            opacity={i % 3 === 0 ? 0.9 : 0.42}
            transform={`rotate(${deg} 70 70)`}
          />
        ))}
      </g>

      {/* 转动虚线环 */}
      <circle
        className="ge-ring"
        cx="70"
        cy="70"
        r="54"
        stroke="#ff5a63"
        strokeWidth="1"
        strokeDasharray="3 9"
        opacity="0.45"
      />

      {/* 静止细环 */}
      <circle cx="70" cy="70" r="47" stroke="#ff5a63" strokeWidth="0.8" opacity="0.22" />

      {/* 伞面：顶部弧形 + 底部四段波浪（伞边） */}
      <path
        d="M28 58 Q70 16 112 58 Q102 68 92 58 Q81 68 70 58 Q59 68 48 58 Q38 68 28 58 Z"
        fill={`url(#${id}-canopy)`}
        stroke="#ff5a63"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />

      {/* 伞骨：从伞尖射向伞边 */}
      <g stroke="#ff8b92" strokeWidth="1" opacity="0.75">
        <line x1="70" y1="22" x2="48" y2="58" />
        <line x1="70" y1="22" x2="59" y2="58" />
        <line x1="70" y1="22" x2="81" y2="58" />
        <line x1="70" y1="22" x2="92" y2="58" />
      </g>

      {/* 伞尖 */}
      <circle cx="70" cy="20.5" r="2" fill="#ffe1e3" />

      {/* 伞杆 + 矛尖：千机伞最经典的两态，一根轴上下贯通 */}
      <line x1="70" y1="22" x2="70" y2="104" stroke={`url(#${id}-shaft)`} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M70 116 L65.4 101 L74.6 101 Z" fill="#ff5a63" />
      <path d="M70 116 L70 101" stroke="#ffe1e3" strokeWidth="0.9" opacity="0.9" />

      {/* 握把环 */}
      <rect x="64.5" y="88" width="11" height="3" rx="1.5" fill="#ff8b92" opacity="0.7" />
    </svg>
  )
}

/** 一条极细的伞骨装饰线，用来铺在卡片/面板背景上 */
export function GloryRibs({ count = 14, opacity = 0.16 }: { count?: number; opacity?: number }) {
  return (
    <svg className="glory-ribs" viewBox="0 0 200 200" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const deg = (180 / (count - 1)) * i
        return (
          <line
            key={deg}
            x1="100"
            y1="100"
            x2={100 + 260 * Math.cos((deg * Math.PI) / 180)}
            y2={100 - 260 * Math.sin((deg * Math.PI) / 180)}
            stroke="#ff5a63"
            strokeWidth="0.6"
            opacity={opacity}
          />
        )
      })}
    </svg>
  )
}
