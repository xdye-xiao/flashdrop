import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

/**
 * 一键开发模式：
 *   1. 用 esbuild 编译主进程 / 预加载脚本
 *   2. 启动 Vite 开发服务器（渲染进程热更新）
 *   3. 等 Vite 就绪后拉起 Electron，把地址通过环境变量传进去
 * Ctrl+C 或关闭窗口时三个进程一起退出。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const electronPath = require('electron')

/**
 * 有些终端（例如从某些 IDE 里继承的环境）会带 ELECTRON_RUN_AS_NODE=1，
 * 那样拉起的 electron 会退化成纯 Node 进程，主进程 API 全部拿不到。
 * 这里统一清掉，保证开发模式一定能开出窗口。
 */
const electronEnv = (base) => {
  const env = { ...base }
  delete env.ELECTRON_RUN_AS_NODE
  return env
}

const build = spawnSync(process.execPath, [path.join(root, 'scripts/build-main.mjs')], {
  cwd: root,
  stdio: 'inherit',
})
if (build.status !== 0) process.exit(build.status ?? 1)

const vite = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js')], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
})

let electron
let started = false

const startElectron = (url) => {
  if (started) return
  started = true
  console.log(`[dev] 渲染进程就绪：${url}`)
  electron = spawn(electronPath, ['.'], {
    cwd: root,
    stdio: 'inherit',
    env: electronEnv({ ...process.env, VITE_DEV_SERVER_URL: url }),
  })
  electron.on('exit', (code) => {
    console.log(`[dev] Electron 退出（code=${code}），关闭开发服务器`)
    vite.kill()
    process.exit(code ?? 0)
  })
}

/**
 * Vite 的就绪信息里夹着 ANSI 颜色码，而且 5173 被别的程序占用时会自动顺延端口，
 * 所以先把颜色码剥掉、把输出累积成整段，再按实际打印出的地址拉起 Electron。
 */
const stripAnsi = (text) => text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')

let output = ''
const scan = (chunk) => {
  const text = chunk.toString()
  process.stdout.write(text)
  if (started) return
  output += stripAnsi(text)
  const match = /Local:\s+(https?:\/\/\S+)/.exec(output)
  if (match) {
    output = ''
    startElectron(match[1].replace(/\/$/, ''))
  }
}

vite.stdout.on('data', scan)
vite.stderr.on('data', (chunk) => process.stderr.write(chunk))
vite.on('exit', (code) => {
  if (!started) {
    console.error('[dev] Vite 启动失败')
    process.exit(code ?? 1)
  }
})

const shutdown = () => {
  electron?.kill()
  vite.kill()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

setTimeout(() => {
  if (!started) {
    console.error('[dev] 等待 Vite 超时，试试手动 npm run build:renderer')
    shutdown()
  }
}, 60000)
