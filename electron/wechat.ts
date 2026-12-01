import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * 微信「文件消息」本地落盘扫描器。
 *
 * 只做一件事：把微信 PC 端已经下载到磁盘上的**原始文件**列出来，
 * 让用户一键丢进分享区给手机下载。
 *
 * 刻意不碰的东西：
 *  - 聊天数据库（msg*.db 是 SQLCipher 加密的，读了也没有意义，还会碰到隐私红线）
 *  - 图片 / 表情 / 视频缓存（3.x 的 .dat 是异或加密的，且微信发出去的图本身已经压过一遍）
 *
 * 目录结构（两条都实测过）：
 *  微信 4.x  %USERPROFILE%\Documents\xwechat_files\<wxid>_<hash>\msg\file\YYYY-MM\xxx.pdf
 *  微信 3.x  %USERPROFILE%\Documents\WeChat Files\<wxid>\FileStorage\File\YYYY-MM\xxx.pdf
 */

export interface WechatFile {
  path: string
  name: string
  size: number
  mtime: number
  source: 'wx4' | 'wx3' | 'custom'
}

export interface WechatScanResult {
  /** 本次实际扫描的目录，界面上直接显示，扫不到时方便用户自己判断 */
  roots: { dir: string; source: string }[]
  files: WechatFile[]
  /** 因为超过天数阈值被跳过的数量，用来解释「为什么只有这些」 */
  skipped: number
}

const MAX_FILES = 400
const SKIP_DIRS = new Set(['temp', 'tmp', 'cache', 'attach', 'resource', 'config', 'db_storage', 'migrate'])
const SKIP_EXT = new Set(['.tmp', '.db', '.db-wal', '.db-shm', '.dat', '.ini', '.log'])

function isDir(target: string) {
  try {
    return fs.statSync(target).isDirectory()
  } catch {
    return false
  }
}

function childDirs(dir: string) {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
  } catch {
    return []
  }
}

/** 探测本机可能存在的微信数据根目录（按 wxid 逐个展开到真正放文件的月份目录） */
export function detectRoots(custom?: string): { dir: string; source: WechatFile['source'] }[] {
  const roots: { dir: string; source: WechatFile['source'] }[] = []
  const push = (dir: string, source: WechatFile['source']) => {
    if (isDir(dir) && !roots.some((item) => item.dir === dir)) roots.push({ dir, source })
  }

  // 用户手动指定优先：可能是 msg/file、也可能是 xwechat_files 这一层，两种都试
  if (custom && isDir(custom)) {
    push(custom, 'custom')
    for (const name of childDirs(custom)) {
      push(path.join(custom, name, 'msg', 'file'), 'custom')
      push(path.join(custom, name, 'FileStorage', 'File'), 'custom')
    }
  }

  const bases: { base: string; rel: string[]; source: WechatFile['source'] }[] = [
    { base: path.join(os.homedir(), 'Documents', 'xwechat_files'), rel: ['msg', 'file'], source: 'wx4' },
    { base: path.join(os.homedir(), 'Documents', 'WeChat Files'), rel: ['FileStorage', 'File'], source: 'wx3' },
    { base: path.join('D:', 'Documents', 'xwechat_files'), rel: ['msg', 'file'], source: 'wx4' },
    { base: path.join('D:', 'WeChat Files'), rel: ['FileStorage', 'File'], source: 'wx3' },
    { base: path.join('E:', 'WeChat Files'), rel: ['FileStorage', 'File'], source: 'wx3' },
  ]

  for (const { base, rel, source } of bases) {
    if (!isDir(base)) continue
    for (const name of childDirs(base)) {
      if (name.toLowerCase() === 'all_users' || name === 'Applet' || name === 'WMPF' || name === 'Backup') continue
      push(path.join(base, name, ...rel), source)
    }
  }

  return roots
}

function walk(dir: string, source: WechatFile['source'], cutoff: number, out: WechatFile[], depth = 0) {
  if (depth > 3 || out.length >= MAX_FILES * 4) return
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name.toLowerCase())) continue
      walk(full, source, cutoff, out, depth + 1)
      continue
    }
    if (!entry.isFile()) continue
    if (entry.name.startsWith('.')) continue
    if (SKIP_EXT.has(path.extname(entry.name).toLowerCase())) continue
    let stat: fs.Stats
    try {
      stat = fs.statSync(full)
    } catch {
      continue
    }
    if (!stat.size) continue
    out.push({ path: full, name: entry.name, size: stat.size, mtime: stat.mtimeMs, source })
  }
}

export function scanWechat(custom: string, days: number): WechatScanResult {
  const span = Math.min(Math.max(days || 30, 1), 365)
  const cutoff = Date.now() - span * 86400_000
  const roots = detectRoots(custom || undefined)
  const files: WechatFile[] = []
  let skipped = 0

  for (const root of roots) {
    const found: WechatFile[] = []
    walk(root.dir, root.source, cutoff, found)
    for (const item of found) {
      if (item.mtime < cutoff) {
        skipped += 1
        continue
      }
      files.push(item)
    }
  }

  // 同一路径可能被多个根目录扫到（自定义目录套在默认目录里），按路径去重
  const seen = new Set<string>()
  const unique = files.filter((item) => {
    if (seen.has(item.path)) return false
    seen.add(item.path)
    return true
  })

  unique.sort((a, b) => b.mtime - a.mtime)

  return {
    roots: roots.map((root) => ({ dir: root.dir, source: root.source })),
    files: unique.slice(0, MAX_FILES),
    skipped,
  }
}
