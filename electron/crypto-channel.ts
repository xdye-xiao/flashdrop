import crypto from 'node:crypto'

/**
 * 电脑 ↔ 电脑的端到端加密通道（v1.3）。
 *
 * 为什么只能先做电脑之间：手机走的是局域网 http，**不是安全上下文**，
 * 浏览器不给 crypto.subtle，纯 JS 跑 AES-GCM 处理几百兆会慢到不可用。
 * 两端都是 Node 就完全没有这个限制。
 *
 * 方案：
 *  1. X25519 临时密钥交换（每次传输新生成，退出即失效），ECDH 出共享密钥
 *  2. HKDF-SHA256 派生出 32 字节会话密钥
 *  3. 文件按 256 KB 分块，每块独立 AES-256-GCM（每块随机 12 字节 IV）
 *  4. 帧格式：[4B 明文长度][12B IV][密文][16B tag]
 *
 * 分块而不是整文件一次加密，是为了保住「断点续传」和「不占内存」这两个既有特性：
 * 接收端收齐一块就能解密写盘，中断了也只能从块边界重来。
 */

export const CHUNK = 256 * 1024
export const IV_LEN = 12
export const TAG_LEN = 16
export const FRAME_HEADER = 4 + IV_LEN
/** 每个分块除明文外多出来的字节数：4 字节长度 + 12 字节 IV + 16 字节 tag */
export const FRAME_OVERHEAD = FRAME_HEADER + TAG_LEN

const SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex')
const HKDF_INFO = 'flashdrop-e2e-v1'

export interface KeyPair {
  privateKey: crypto.KeyObject
  /** 32 字节原始公钥（base64），随 offer 一起发出去 */
  pub: string
}

export function createKeyPair(): KeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519')
  const der = publicKey.export({ type: 'spki', format: 'der' })
  return { privateKey, pub: der.subarray(der.length - 32).toString('base64') }
}

function publicKeyFromRaw(raw: string): crypto.KeyObject {
  const bytes = Buffer.from(raw, 'base64')
  if (bytes.length !== 32) throw new Error('公钥格式不对')
  return crypto.createPublicKey({ key: Buffer.concat([SPKI_PREFIX, bytes]), format: 'der', type: 'spki' })
}

/** 由自己的私钥和对面的公钥算出同一个会话密钥 */
export function deriveSessionKey(self: KeyPair, peerPub: string): Buffer {
  const shared = crypto.diffieHellman({ privateKey: self.privateKey, publicKey: publicKeyFromRaw(peerPub) })
  const derived = crypto.hkdfSync('sha256', shared, Buffer.alloc(0), HKDF_INFO, 32)
  return Buffer.from(new Uint8Array(derived))
}

/** 加密一个分块，返回整帧 */
export function sealChunk(key: Buffer, plain: Buffer): Buffer {
  const iv = crypto.randomBytes(IV_LEN)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  const head = Buffer.alloc(FRAME_HEADER)
  head.writeUInt32BE(plain.length, 0)
  iv.copy(head, 4)
  return Buffer.concat([head, body, cipher.getAuthTag()])
}

/** 解一个完整帧；tag 不对会抛异常（说明被改过或密钥不匹配） */
export function openChunk(key: Buffer, frame: Buffer): Buffer {
  const plainLen = frame.readUInt32BE(0)
  const iv = frame.subarray(4, 4 + IV_LEN)
  const body = frame.subarray(FRAME_HEADER, FRAME_HEADER + plainLen)
  const tag = frame.subarray(FRAME_HEADER + plainLen, FRAME_HEADER + plainLen + TAG_LEN)
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()])
}

/** 分块流式解密：网络来的字节可能半帧半帧地到，这里负责攒够一帧再解 */
export class ChunkDecoder {
  private pending = Buffer.alloc(0)

  constructor(private key: Buffer) {}

  /** 喂一段密文，返回这次能解出来的明文块（可能为空） */
  push(chunk: Buffer): Buffer[] {
    this.pending = Buffer.concat([this.pending, chunk])
    const out: Buffer[] = []
    while (this.pending.length >= FRAME_HEADER) {
      const plainLen = this.pending.readUInt32BE(0)
      if (plainLen > CHUNK) throw new Error('分块长度异常，可能是密钥不匹配')
      const frameLen = FRAME_HEADER + plainLen + TAG_LEN
      if (this.pending.length < frameLen) break
      out.push(openChunk(this.key, this.pending.subarray(0, frameLen)))
      this.pending = this.pending.subarray(frameLen)
    }
    return out
  }

  /** 收尾检查：不能有半帧残留 */
  end(): void {
    if (this.pending.length !== 0) throw new Error('密文不完整，文件被截断')
  }
}

/** 明文总长 → 密文总长 */
export function encryptedSize(plainSize: number): number {
  if (plainSize <= 0) return 0
  const full = Math.floor(plainSize / CHUNK)
  const rest = plainSize % CHUNK
  return full * (CHUNK + FRAME_OVERHEAD) + (rest > 0 ? rest + FRAME_OVERHEAD : 0)
}

/**
 * 断点续传的对齐：接收端只上报「已写入的明文字节」，
 * 这里换算成「已完成的整块数」，再给出两边各自的起点，
 * 半块数据一律丢掉重传——块的 tag 绑定了整块内容，没法拼接。
 */
export function alignResume(plainReceived: number): { plainOffset: number; cipherOffset: number; chunks: number } {
  const chunks = Math.floor(Math.max(0, plainReceived) / CHUNK)
  return { plainOffset: chunks * CHUNK, cipherOffset: chunks * (CHUNK + FRAME_OVERHEAD), chunks }
}
