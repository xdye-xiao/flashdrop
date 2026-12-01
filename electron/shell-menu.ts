import { execFile } from 'node:child_process'

/**
 * Windows 资源管理器右键菜单集成。
 *
 * 只写 HKCU（当前用户），不需要管理员权限；卸载时把同样的键删掉，
 * 不留任何系统级残留。
 *
 * 两条实现路径：
 *  1. 首选 `reg.exe`，最快；
 *  2. 万一 reg.exe 被安全软件/策略拦了（报「程序已被阻止」），退到 PowerShell 的
 *     .NET 注册表 API —— 用 -EncodedCommand 传脚本，避免中文和引号在多层转义里丢字符。
 *
 * 两个现实约束，代码绕不过去，只能写清楚：
 *  1. Windows 11 把第三方菜单收进「显示更多选项」（Shift+F10），想进新版一级菜单
 *     必须做 MSIX 稀疏包，成本远大于收益；
 *  2. 多选文件时系统会逐文件回调一次（MultiSelectModel=Player），所以是逐个加入分享区。
 */

const ROOT = 'Software\\Classes\\*\\shell\\FlashDrop'
const MENU_KEY = `HKCU\\${ROOT}`
const CMD_KEY = `${MENU_KEY}\\command`
const LABEL = '用闪传发送到手机'

function exec(bin: string, args: string[]): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    try {
      execFile(bin, args, { windowsHide: true, timeout: 15000 }, (error, stdout, stderr) => {
        resolve({ ok: !error, out: `${stdout || ''}${stderr || ''}`.trim() })
      })
    } catch (error) {
      // 安全软件把 reg.exe 拉黑时，spawn 会直接抛同步异常，这里必须兜住，
      // 否则整条 fallback 链断掉，UI 上只看到「什么都没发生」
      resolve({ ok: false, out: String(error) })
    }
  })
}

/** 用 PowerShell 跑一段脚本；-EncodedCommand 是 UTF-16LE base64，杜绝转义问题 */
function runPowerShell(script: string): Promise<{ ok: boolean; out: string }> {
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  return exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded])
}

const psQuote = (value: string) => `'${value.replace(/'/g, "''")}'`

async function writeMenu(exePath: string): Promise<boolean> {
  if (process.platform !== 'win32') return false
  const command = `"${exePath}" --share "%1"`

  const quick = await Promise.all([
    exec('reg', ['add', MENU_KEY, '/ve', '/t', 'REG_SZ', '/d', LABEL, '/f']),
    exec('reg', ['add', MENU_KEY, '/v', 'Icon', '/t', 'REG_SZ', '/d', exePath, '/f']),
    exec('reg', ['add', MENU_KEY, '/v', 'MultiSelectModel', '/t', 'REG_SZ', '/d', 'Player', '/f']),
    exec('reg', ['add', CMD_KEY, '/ve', '/t', 'REG_SZ', '/d', command, '/f']),
  ])
  if (quick.every((item) => item.ok)) return true

  const script = [
    `$root = [Microsoft.Win32.Registry]::CurrentUser`,
    `$key = $root.CreateSubKey(${psQuote(ROOT)})`,
    `$key.SetValue('', ${psQuote(LABEL)})`,
    `$key.SetValue('Icon', ${psQuote(exePath)})`,
    `$key.SetValue('MultiSelectModel', 'Player')`,
    `$cmd = $key.CreateSubKey('command')`,
    `$cmd.SetValue('', ${psQuote(command)})`,
    `$cmd.Close(); $key.Close()`,
    `Write-Output 'FLASHDROP_OK'`,
  ].join('; ')
  const fallback = await runPowerShell(script)
  if (!fallback.ok || !fallback.out.includes('FLASHDROP_OK')) {
    console.error('[shellmenu] 写入右键菜单失败', quick.map((item) => item.out).join(' | '), fallback.out)
  }
  return fallback.ok && fallback.out.includes('FLASHDROP_OK')
}

async function deleteMenu(): Promise<boolean> {
  if (process.platform !== 'win32') return false
  const quick = await exec('reg', ['delete', MENU_KEY, '/f'])
  if (quick.ok) return true
  const fallback = await runPowerShell(
    [
      `$root = [Microsoft.Win32.Registry]::CurrentUser`,
      `$root.DeleteSubKeyTree(${psQuote(ROOT)}, $false)`,
      `Write-Output 'FLASHDROP_OK'`,
    ].join('; '),
  )
  return fallback.ok && fallback.out.includes('FLASHDROP_OK')
}

async function menuExists(): Promise<boolean> {
  if (process.platform !== 'win32') return false
  const quick = await exec('reg', ['query', MENU_KEY])
  if (quick.ok) return true
  const fallback = await runPowerShell(
    [
      `$root = [Microsoft.Win32.Registry]::CurrentUser`,
      `$key = $root.OpenSubKey(${psQuote(ROOT)})`,
      `if ($key) { Write-Output $key.GetValue(''); $key.Close() } else { Write-Output 'NONE' }`,
    ].join('; '),
  )
  return fallback.ok && !fallback.out.includes('NONE')
}

export const installShellMenu = (exePath: string) => writeMenu(exePath)
export const removeShellMenu = () => deleteMenu()
export const shellMenuInstalled = () => menuExists()

/** 从启动参数里取出右键菜单带上来的文件路径（可能多个文件各调用一次） */
export function sharePathsFromArgv(argv: string[]): string[] {
  const paths: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--share') {
      // Electron 会把 Chromium 的开关（如 --allow-file-access-from-files）插到
      // --share 和真实路径之间，所以这里要跳过后续所有 -- 开头的参数
      let j = i + 1
      while (j < argv.length && argv[j].startsWith('--')) j++
      if (j < argv.length) {
        paths.push(argv[j])
        i = j
      }
      continue
    }
    if (arg.startsWith('--share=')) {
      const value = arg.slice('--share='.length)
      if (value) paths.push(value)
    }
  }
  return paths
}
