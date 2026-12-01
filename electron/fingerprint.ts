import crypto from 'node:crypto'
import fs from 'node:fs'

/**
 * 文件「采样指纹」：大小 + 头 256KB + 尾 256KB 的 SHA-256。
 *
 * 为什么不整文件哈希：手机浏览器里没有流式哈希（WebCrypto 只能一次吃进内存），
 * 几百兆的文件全读一遍会把页面内存打爆，而且白白多花一遍 I/O。
 * 采样对「同一份文件」已经足够——命中还要求同名同大小，误判概率可以忽略。
 */
const SAMPLE = 256 * 1024

export function fingerprintOfBuffers(size: number, head: Buffer, tail: Buffer): string {
  const header = Buffer.alloc(8)
  header.writeBigUInt64LE(BigInt(size))
  return crypto.createHash('sha256').update(header).update(head).update(tail).digest('hex')
}

/** 读取磁盘文件的采样指纹 */
export function fingerprintOfFile(filePath: string): string | null {
  let fd: number | undefined
  try {
    const stat = fs.statSync(filePath)
    if (!stat.isFile()) return null
    fd = fs.openSync(filePath, 'r')
    // 头尾各取最多 256KB，小文件时两段会重叠——必须和浏览器端算法完全一致，
    // 否则手机算出来的指纹和电脑永远对不上，秒传就永远不会命中
    const headLen = Math.min(SAMPLE, stat.size)
    const head = Buffer.alloc(headLen)
    if (headLen > 0) fs.readSync(fd, head, 0, headLen, 0)
    const tailLen = Math.min(SAMPLE, stat.size)
    const tail = Buffer.alloc(tailLen)
    if (tailLen > 0) fs.readSync(fd, tail, 0, tailLen, Math.max(0, stat.size - tailLen))
    return fingerprintOfBuffers(stat.size, head, tail)
  } catch {
    return null
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch {
        /* ignore */
      }
    }
  }
}
