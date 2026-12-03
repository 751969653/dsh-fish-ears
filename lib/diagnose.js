// 环境诊断：告诉用户（和模型）「这台机器还差什么」。
//
// 原则：**只报告，不代劳**。插件绝不自己去装外部程序（ffmpeg 之类），
// 只把缺什么、为什么需要、该让谁去做写清楚；用户让 DSH 装好之后，
// 再点一次「重新检查」，这一项就该自己变绿。
//
// 结果结构：
//   { ok, problems, warnings, checkedAt, checks: [{ id, label, status, detail, hint, reference }] }
// status: ok / warn / fail / skip

import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

const STATUS = { ok: 'ok', warn: 'warn', fail: 'fail', skip: 'skip' }

/** 各平台常见的 ffmpeg 安装方式，只作参考文字，插件不会执行它们。 */
function ffmpegReference() {
  if (process.platform === 'win32') return 'winget install Gyan.FFmpeg（装完要重开 DSH 或填绝对路径）'
  if (process.platform === 'darwin') return 'brew install ffmpeg'
  return 'sudo apt install ffmpeg'
}

function checkFfmpeg(probe) {
  if (!probe || probe.ok) {
    return {
      id: 'ffmpeg',
      label: 'ffmpeg（转音频用）',
      status: STATUS.ok,
      detail: probe?.version ? `${probe.version} · ${probe.path}` : '已就绪',
    }
  }
  const why = probe.path ? `找到了 ${probe.path}，但跑不起来：${probe.error}` : '这台机器上没有 ffmpeg'
  return {
    id: 'ffmpeg',
    label: 'ffmpeg（转音频用）',
    status: STATUS.fail,
    detail: `${why}。mp3 / m4a / B站音轨 / 网络音频都要靠它转成 wav；纯 wav 文件不受影响。`,
    hint: '在 DSH 里说一句「帮我装一下 ffmpeg」，它会给你装好；装完回到这里点「重新检查」。',
    reference: ffmpegReference(),
  }
}

function checkLocalModel({ mode, tierLabel, ready, autoDownload, approximateSize }) {
  if (mode === 'cloud') {
    return { id: 'local-model', label: '本地模型', status: STATUS.skip, detail: '当前是「只用云端」，不加载本地模型' }
  }
  const size = approximateSize ? `（约 ${approximateSize}）` : ''
  if (ready) return { id: 'local-model', label: '本地模型', status: STATUS.ok, detail: `${tierLabel} 已装好` }
  if (autoDownload) {
    return {
      id: 'local-model',
      label: '本地模型',
      status: STATUS.warn,
      detail: `${tierLabel} 还没下载${size}，第一次转写时会自动下（要联网、要等一会儿）`,
      hint: '不想等的话，可以在下面点「下载 / 检查当前档位模型」先把模型拉下来。',
    }
  }
  return {
    id: 'local-model',
    label: '本地模型',
    status: STATUS.fail,
    detail: `${tierLabel} 没装，而且「自动下载模型」是关的`,
    hint: '打开「自动下载模型」，或者手动点「下载 / 检查当前档位模型」。',
  }
}

function checkCloud({ mode, configured, allowUpload }) {
  if (mode === 'local') {
    return { id: 'cloud', label: '云端兜底', status: STATUS.skip, detail: '当前是「只用本地」，不会联网' }
  }
  if (!configured) {
    if (mode === 'cloud') {
      return {
        id: 'cloud',
        label: '云端兜底',
        status: STATUS.fail,
        detail: '当前是「只用云端」，但 Base URL / API Key / 模型名 还没配',
        hint: '在下面「云端」里把 Base URL、API Key、模型名填上；或者把「怎么听」改成本地优先。',
      }
    }
    return {
      id: 'cloud',
      label: '云端兜底',
      status: STATUS.skip,
      detail: '没配云端（可选）：本地听不清时才用得上「怎么说的、什么情绪」这类理解能力',
      hint: '想要云端理解就在下面「云端」里填 Base URL、API Key、模型名。',
    }
  }
  if (!allowUpload) {
    const detail = '云端配好了，但「允许上传音频」是关的，实际不会用云端'
    if (mode === 'cloud') {
      return {
        id: 'cloud',
        label: '云端兜底',
        status: STATUS.fail,
        detail,
        hint: '要用云端就把下面「允许上传音频」打开；不想联网就把「怎么听」改成本地优先。',
      }
    }
    return { id: 'cloud', label: '云端兜底', status: STATUS.skip, detail: `${detail}（不想联网就保持这样）` }
  }
  return { id: 'cloud', label: '云端兜底', status: STATUS.ok, detail: '已配置，允许上传' }
}

/** 模型目录能不能建/写——下载模型之前就得知道，不然会卡在很后面才报错。 */
function checkModelDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true })
    const probeFile = path.join(dir, '.write-test')
    const payload = `probe ${Date.now()}`
    fs.writeFileSync(probeFile, payload)
    const back = fs.readFileSync(probeFile, 'utf8')
    fs.rmSync(probeFile, { force: true })
    if (back !== payload) throw new Error('写进去的内容对不上')
    return { id: 'model-dir', label: '模型目录', status: STATUS.ok, detail: dir }
  } catch (error) {
    return {
      id: 'model-dir',
      label: '模型目录',
      status: STATUS.fail,
      detail: `写不进去：${dir}（${String(error?.message ?? error)}）`,
      hint: '在设置里把「模型目录」改成别的可写目录，比如 D:\\fish-ears\\models。',
    }
  }
}

async function checkEngineModule(mode) {
  if (mode === 'cloud') {
    return { id: 'engine', label: '本地引擎依赖', status: STATUS.skip, detail: '只用云端时不需要 sherpa-onnx-node' }
  }
  try {
    await import('sherpa-onnx-node')
    return { id: 'engine', label: '本地引擎依赖', status: STATUS.ok, detail: 'sherpa-onnx-node 能加载' }
  } catch (error) {
    return {
      id: 'engine',
      label: '本地引擎依赖',
      status: STATUS.fail,
      detail: `sherpa-onnx-node 加载失败：${String(error?.message ?? error)}`,
      hint: '在插件目录里跑一次 npm install；装不上多半是没编译环境，改用「只用云端」也能工作。',
    }
  }
}

async function checkHttp({ serverEnabled, port }) {
  if (serverEnabled === false) {
    return { id: 'http', label: '本机接口', status: STATUS.skip, detail: '已关闭（桥接类调用用不了，工具本身正常）' }
  }
  // 只做 TCP 连接，不请求 /health——/health 自己会跑诊断，互相调用会把自己绕进去。
  const listening = await new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port })
    const done = (value) => {
      socket.removeAllListeners()
      socket.destroy()
      resolve(value)
    }
    socket.setTimeout(1200)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
  if (listening) {
    return { id: 'http', label: '本机接口', status: STATUS.ok, detail: `127.0.0.1:${port} 在听` }
  }
  return {
    id: 'http',
    label: '本机接口',
    status: STATUS.warn,
    detail: `127.0.0.1:${port} 连不上`,
    hint: '端口可能被别的程序占了，或者刚改过端口还没重启 DSH；不用本机接口的话可以忽略这一项。',
  }
}

/**
 * 跑一遍全部检查。
 * `ffmpegProbe` 是已经跑过的 probeFfmpeg 结果（没有就传 null）。
 */
export async function runDiagnostics({
  cfg = {},
  modelRoot = '',
  ffmpegProbe = null,
  hasModel = () => false,
  tiers = {},
  cloudConfigured = () => false,
} = {}) {
  const mode = cfg.mode || 'auto'
  const tier = cfg.tier || 'mid'
  const spec = tiers[tier] || {}
  const checks = []

  checks.push(checkFfmpeg(ffmpegProbe))
  checks.push(
    checkLocalModel({
      mode,
      tierLabel: spec.label || tier,
      ready: Boolean(hasModel(modelRoot, tier)),
      autoDownload: cfg.autoDownload !== false,
      approximateSize: spec.approximateSize || '',
    }),
  )
  checks.push(checkCloud({ mode, configured: Boolean(cloudConfigured(cfg)), allowUpload: cfg.cloudAllowUpload === true }))
  checks.push(await checkEngineModule(mode))
  checks.push(checkModelDir(modelRoot))
  checks.push(await checkHttp({ serverEnabled: cfg.serverEnabled !== false, port: Number(cfg.serverPort) || 8771 }))

  const problems = checks.filter((c) => c.status === STATUS.fail)
  const warnings = checks.filter((c) => c.status === STATUS.warn)
  return {
    ok: problems.length === 0,
    problems: problems.length,
    warnings: warnings.length,
    checkedAt: new Date().toISOString(),
    checks,
  }
}

/** 压成一两句话，给工具输出和 /health 用。 */
export function summarizeDiagnostics(diag) {
  if (!diag) return '还没检查'
  if (diag.ok && !diag.warnings) return '环境齐全，能正常用'
  const bad = (diag.checks || []).filter((c) => c.status === STATUS.fail || c.status === STATUS.warn)
  return bad
    .map((c) => {
      const detail = String(c.detail || '').replace(/[。；;,\s]+$/, '')
      return `${c.status === STATUS.fail ? '缺' : '注意'}「${c.label}」：${detail}`
    })
    .join('；')
}