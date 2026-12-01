import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

/**
 * 用纯 Node 生成应用图标（不依赖任何图形库）：
 * 圆角渐变底 + 白色闪电，先 4 倍超采样再降采样得到抗锯齿边缘。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'build')
fs.mkdirSync(outDir, { recursive: true })

const crcTable = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(buf) {
  let c = -1
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0 // filter: none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// 闪电多边形（归一化坐标，最后一点闭合）
const bolt = [
  [0.585, 0.115],
  [0.305, 0.545],
  [0.475, 0.545],
  [0.415, 0.885],
  [0.7, 0.43],
  [0.525, 0.43],
]

function inPolygon(x, y, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function roundedRectAlpha(x, y, radius) {
  const r = radius
  const cx = Math.min(Math.max(x, r), 1 - r)
  const cy = Math.min(Math.max(y, r), 1 - r)
  const dx = x - cx
  const dy = y - cy
  const dist = Math.sqrt(dx * dx + dy * dy)
  return dist <= r ? 1 : 0
}

function render(size) {
  const buffer = Buffer.alloc(size * size * 4)
  const SS = 4 // 超采样倍数
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let cover = 0
      let boltCover = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) / size
          const y = (py + (sy + 0.5) / SS) / size
          if (roundedRectAlpha(x, y, 0.215)) cover++
          if (inPolygon(x, y, bolt)) boltCover++
        }
      }
      const total = SS * SS
      const alpha = cover / total
      const boltAlpha = Math.min(boltCover / total, alpha)
      const t = (px / size + py / size) / 2 // 对角渐变
      let r = Math.round(47 + (106 - 47) * t)
      let g = Math.round(107 + (75 - 107) * t)
      let b = Math.round(255 + (255 - 255) * t)
      // 叠加白色闪电
      r = Math.round(r * (1 - boltAlpha) + 255 * boltAlpha)
      g = Math.round(g * (1 - boltAlpha) + 255 * boltAlpha)
      b = Math.round(b * (1 - boltAlpha) + 255 * boltAlpha)
      const i = (py * size + px) * 4
      buffer[i] = r
      buffer[i + 1] = g
      buffer[i + 2] = b
      buffer[i + 3] = Math.round(alpha * 255)
    }
  }
  return encodePng(size, size, buffer)
}

fs.writeFileSync(path.join(outDir, 'icon.png'), render(512))
fs.writeFileSync(path.join(outDir, 'tray.png'), render(64))
console.log('[icon] 已生成 build/icon.png (512)、build/tray.png (64)')
