/**
 * dsh-fish-ears —— 浏览器半端（设置里新增「小鱼耳朵」一页）
 *
 * client bundle 不是 ESM，是自注册脚本：window.__ModuleLoader__.load({ id, factory })。
 * 进「设置」的方式：slots.inject('settings.section', () => slots.register({...}, () => h(Panel)))。
 * 读写配置走 host 半端的 /api/fish-ears/* 接口。
 */
window.__ModuleLoader__.load({
  id: 'dsh-fish-ears',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const API = '/api/fish-ears'

    const asJson = async (res) => {
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`)
      return data
    }
    const jget = async (p) => asJson(await fetch(API + p, { credentials: 'same-origin' }))
    const jpost = async (p, body) =>
      asJson(
        await fetch(API + p, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body || {}),
        }),
      )

    const line = 'var(--dsw-alias-line-1, rgba(0,0,0,.1))'
    const box = { border: `1px solid ${line}`, borderRadius: 10, padding: '14px 16px', marginBottom: 14 }
    const rowStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '7px 0' }
    const labelStyle = { opacity: 0.75, fontSize: 13 }
    const inputStyle = {
      width: 300,
      padding: '6px 8px',
      borderRadius: 8,
      border: `1px solid ${line}`,
      background: 'transparent',
      color: 'inherit',
      fontSize: 13,
    }
    const hint = { opacity: 0.55, fontSize: 12, marginTop: 6 }
    const sectionTitle = { fontSize: 13, fontWeight: 600, margin: '0 0 6px', opacity: 0.9 }

    // 云端按 token 计费，量小时账单里几乎看不见，这里直接把累计值摊在脸上。
    function formatTokens(n) {
      const v = Number(n) || 0
      if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`
      if (v >= 1000) return `${(v / 1000).toFixed(1)}K`
      return String(v)
    }

    const dim = (disabled) => (disabled ? { opacity: 0.45, cursor: 'not-allowed' } : null)

    function Switch({ on, onChange, disabled }) {
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': !!on,
          disabled: !!disabled,
          onClick: () => { if (!disabled) onChange(!on) },
          style: {
            width: 40,
            height: 23,
            borderRadius: 999,
            border: 0,
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.45 : 1,
            position: 'relative',
            background: on ? 'var(--dsw-alias-accent-1, #2f6df6)' : 'rgba(0,0,0,.18)',
          },
        },
        h('span', {
          style: {
            position: 'absolute',
            top: 3,
            left: on ? 20 : 3,
            width: 17,
            height: 17,
            borderRadius: '50%',
            background: '#fff',
            transition: 'left .15s',
          },
        }),
      )
    }

    function Text({ value, onSave, placeholder, type, disabled }) {
      const [draft, setDraft] = React.useState(value ?? '')
      React.useEffect(() => setDraft(value ?? ''), [value])
      return h('input', {
        type: type || 'text',
        value: draft,
        placeholder: placeholder || '',
        disabled: !!disabled,
        onChange: (e) => setDraft(e.target.value),
        onBlur: () => {
          if (!disabled && draft !== (value ?? '')) onSave(draft)
        },
        style: { ...inputStyle, ...dim(disabled) },
      })
    }

    function Select({ value, options, onSave, disabled }) {
      return h(
        'select',
        {
          value: value ?? '',
          disabled: !!disabled,
          onChange: (e) => { if (!disabled) onSave(e.target.value) },
          style: { ...inputStyle, width: 180, ...dim(disabled) },
        },
        options.map((opt) => h('option', { key: opt.value, value: opt.value }, opt.label)),
      )
    }

    // 环境诊断：缺什么就直说，并告诉用户「让 DSH 去装」——插件自己绝不安装外部程序。
    const STATUS_COLOR = { ok: '#2f9e44', warn: '#e8a33d', fail: '#e5484d', skip: 'inherit' }
    const STATUS_MARK = { ok: '✓', warn: '!', fail: '×', skip: '–' }
    const btnStyle = {
      padding: '4px 10px',
      borderRadius: 8,
      border: `1px solid ${line}`,
      background: 'transparent',
      color: 'inherit',
      cursor: 'pointer',
      fontSize: 12,
    }

    function DiagnoseBox({ diag, busy, onRecheck }) {
      const [showAll, setShowAll] = React.useState(false)
      const checks = diag?.checks || []
      const bad = checks.filter((c) => c.status === 'fail' || c.status === 'warn')
      const rest = checks.filter((c) => c.status !== 'fail' && c.status !== 'warn')

      const rowOf = (c) =>
        h(
          'div',
          { key: c.id, style: { padding: '6px 0', borderTop: `1px solid ${line}` } },
          h(
            'div',
            { style: { display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' } },
            h('span', { style: { color: STATUS_COLOR[c.status] || 'inherit', fontWeight: 600, minWidth: 10 } }, STATUS_MARK[c.status] || '·'),
            h('span', { style: { fontSize: 13 } }, c.label),
            h('span', { style: { ...hint, marginTop: 0, flex: 1 } }, c.detail),
          ),
          c.hint ? h('div', { style: { ...hint, paddingLeft: 20 } }, c.hint) : null,
          c.reference
            ? h('div', { style: { ...hint, paddingLeft: 20, opacity: 0.45 } }, `参考命令（插件不会替你执行）：${c.reference}`)
            : null,
        )

      const summary = !diag
        ? busy
          ? '正在检查…'
          : '还没检查'
        : diag.ok
          ? diag.warnings
            ? `能正常用，有 ${diag.warnings} 处要注意`
            : '全都齐了，能正常用'
          : `有 ${diag.problems} 处会直接挡住使用`

      return h(
        'div',
        { style: { ...box, ...(diag && !diag.ok ? { borderColor: STATUS_COLOR.fail } : null) } },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 } },
          h('p', { style: { ...sectionTitle, margin: 0 } }, '环境诊断'),
          h('button', { type: 'button', onClick: onRecheck, disabled: busy, style: { ...btnStyle, ...dim(busy) } }, busy ? '检查中…' : '重新检查'),
        ),
        h('div', { style: { fontSize: 12, opacity: 0.75, margin: '6px 0 4px' } }, summary),
        bad.map(rowOf),
        diag && !bad.length ? h('div', { style: { ...hint, paddingTop: 4 } }, '没有发现缺的东西。') : null,
        rest.length
          ? h(
              'button',
              { type: 'button', onClick: () => setShowAll(!showAll), style: { ...btnStyle, marginTop: 8 } },
              showAll ? '收起其它检查' : `看其它 ${rest.length} 项检查`,
            )
          : null,
        showAll ? rest.map(rowOf) : null,
      )
    }

    function Panel() {
      const [state, setState] = React.useState({ cfg: null, status: null, models: null, note: '', busy: '' })
      const [error, setError] = React.useState('')
      const [diag, setDiag] = React.useState(null)
      const [diagBusy, setDiagBusy] = React.useState(false)

      const loadDiag = async (force) => {
        setDiagBusy(true)
        try {
          setDiag(await jget(`/diagnose${force ? '?force=1' : ''}`))
        } catch (e) {
          // 诊断失败不该把整页打成错误态：显示在诊断块里就够了
          setDiag({ ok: false, problems: 1, warnings: 0, checks: [{ id: 'diag', label: '诊断没跑起来', status: 'fail', detail: String(e.message || e) }] })
        } finally {
          setDiagBusy(false)
        }
      }

      const load = async () => {
        try {
          const data = await jget('/status')
          let models = null
          try {
            models = await jget('/models')
          } catch {
            /* models 只是附加信息 */
          }
          setState((prev) => ({ ...prev, cfg: data.config, status: data, models }))
          setError('')
        } catch (e) {
          setError(String(e.message || e))
        }
      }

      React.useEffect(() => {
        load()
        loadDiag(false)
      }, [])

      const flash = (note) => {
        setState((prev) => ({ ...prev, note }))
        setTimeout(() => setState((prev) => ({ ...prev, note: '' })), 4000)
      }

      const patch = async (body) => {
        try {
          const data = await jpost('/config', body)
          const models = await jget('/models').catch(() => null)
          setState((prev) => ({ ...prev, cfg: data.config, status: data.status, models }))
          const extra = data.restartRequired && data.restartRequired.length ? `；${data.restartRequired[0]}` : ''
          flash(`${data.message || '已保存'}${extra}`)
          setError('')
        } catch (e) {
          setError(String(e.message || e))
        }
      }

      const download = async (tier) => {
        setState((prev) => ({ ...prev, busy: `正在下载 ${tier} 模型…` }))
        try {
          const data = await jpost('/models', { tier })
          flash(data.ok ? `模型已就绪（${data.sizeMB}MB）` : '模型下载没成功')
          await load()
        } catch (e) {
          setError(String(e.message || e))
        } finally {
          setState((prev) => ({ ...prev, busy: '' }))
        }
      }

      const cfg = state.cfg
      const st = state.status
      if (!cfg) {
        return h('div', { style: { padding: 8 } }, error ? `加载失败：${error}` : '正在读取小鱼耳朵的配置…')
      }

      const localLabel = st?.local?.ready
        ? `${st.local.label}（${st.local.sizeMB}MB，${st.local.loaded ? '已加载' : '未加载'}）`
        : `${st?.local?.label || cfg.tier}（还没下载）`
      const cloudLabel = st?.cloud?.configured ? `${st.cloud.model || '已配置'}` : '没配'
      const quota = st?.quota || {}
      const cloudOnly = cfg.mode === 'cloud'

      return h(
        'div',
        null,
        h('h3', { style: { margin: '0 0 4px', fontSize: 15 } }, '小鱼耳朵'),
        h(
          'p',
          { style: { ...hint, marginTop: 0, marginBottom: 14 } },
          `离线转写 + 云端理解。本地：${localLabel} ｜ 云端：${cloudLabel} ｜ 本机接口：${
            st?.server?.enabled === false ? '未开启' : `127.0.0.1:${st?.server?.port ?? cfg.serverPort}`
          } ｜ 今天云端：${quota.calls ?? 0}/${quota.callLimit || '∞'} 次、${quota.seconds ?? 0}/${
            quota.secondLimit || '∞'
          } 秒、${formatTokens(quota.tokens)} tokens`,
        ),
        error ? h('div', { style: { ...box, borderColor: '#e5484d', color: '#e5484d' } }, error) : null,
        state.note ? h('div', { style: { fontSize: 12, opacity: 0.75, marginBottom: 10 } }, state.note) : null,
        h(DiagnoseBox, { diag, busy: diagBusy, onRecheck: () => loadDiag(true) }),

        h(
          'div',
          { style: box },
          h('p', { style: sectionTitle }, '引擎'),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '怎么听'),
            h(Select, {
              value: cfg.mode,
              options: [
                { value: 'auto', label: '本地优先，必要时上云' },
                { value: 'local', label: '只用本地' },
                { value: 'cloud', label: '只用云端' },
              ],
              onSave: (v) => patch({ mode: v }),
            }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '本地模型强度'),
            h(Select, {
              value: cfg.tier,
              disabled: cloudOnly,
              options: (state.models?.tiers || [
                { tier: 'low', label: '低 · Paraformer 小' },
                { tier: 'mid', label: '中 · SenseVoice Small' },
                { tier: 'high', label: '高 · Paraformer 大' },
              ]).map((t) => ({ value: t.tier, label: `${t.label}${t.ready ? ' ✓' : ''}` })),
              onSave: (v) => patch({ tier: v }),
            }),
          ),
          cloudOnly
            ? h('p', { style: { ...labelStyle, margin: '2px 0 0', fontSize: 12.5, lineHeight: 1.6 } },
                '只用云端时不加载本地模型，这几项先灰着；哪天切回「本地优先」或「只用本地」，它们会自己亮起来，之前选的档位还在。')
            : null,
          h(
            'div',
            { style: { ...rowStyle, justifyContent: 'flex-end', gap: 10 } },
            state.busy
              ? h('span', { style: labelStyle }, state.busy)
              : h(
                  'button',
                  {
                    type: 'button',
                    disabled: cloudOnly,
                    onClick: () => { if (!cloudOnly) download(cfg.tier) },
                    style: {
                      padding: '7px 14px',
                      borderRadius: 8,
                      fontSize: 13,
                      border: '1px solid transparent',
                      background: cloudOnly ? 'rgba(0,0,0,.12)' : 'var(--dsw-alias-accent-1, #2f6df6)',
                      color: cloudOnly ? 'rgba(0,0,0,.35)' : '#fff',
                      cursor: cloudOnly ? 'not-allowed' : 'pointer',
                    },
                  },
                  '下载 / 检查当前档位模型',
                ),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '模型目录'),
            h(Text, {
              value: cfg.modelDir,
              disabled: cloudOnly,
              placeholder: '留空 = ~/.dsh/fish-ears/models',
              onSave: (v) => patch({ modelDir: v }),
            }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '自动下载模型'),
            h(Switch, { on: cfg.autoDownload !== false, disabled: cloudOnly, onChange: (v) => patch({ autoDownload: v }) }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, 'ffmpeg 路径'),
            h(Text, { value: cfg.ffmpegPath, placeholder: '留空自动找', onSave: (v) => patch({ ffmpegPath: v }) }),
          ),
        ),

        h(
          'div',
          { style: box },
          h('p', { style: sectionTitle }, '云端（火山方舟 / 百炼 / Gemini）'),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, 'Base URL'),
            h(Text, {
              value: cfg.cloudBaseUrl,
              placeholder: 'https://ark.cn-beijing.volces.com/api/v3',
              onSave: (v) => patch({ cloudBaseUrl: v }),
            }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, 'API Key'),
            h(Text, {
              value: '',
              placeholder: cfg.cloudApiKeySet ? '已填写，留空表示不改' : 'sk-…',
              onSave: (v) => (v ? patch({ cloudApiKey: v }) : null),
            }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '模型名'),
            h(Text, {
              value: cfg.cloudModel,
              placeholder: 'qwen3.8-omni-flash',
              onSave: (v) => patch({ cloudModel: v }),
            }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '允许上传音频到云端'),
            h(Switch, { on: cfg.cloudAllowUpload === true, onChange: (v) => patch({ cloudAllowUpload: v }) }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '要「理解」时交给云端'),
            h(Switch, { on: cfg.cloudOnUnderstand !== false, onChange: (v) => patch({ cloudOnUnderstand: v }) }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '长音频改走云端（秒）'),
            h(Text, {
              value: String(cfg.cloudLongAudioSec ?? 120),
              onSave: (v) => patch({ cloudLongAudioSec: Number(v) || 0 }),
            }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '本地结果太短就补救（字）'),
            h(Text, { value: String(cfg.cloudMinChars ?? 2), onSave: (v) => patch({ cloudMinChars: Number(v) || 0 }) }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '低延迟队列（方舟 fast，需控制台开通）'),
            h(Switch, { on: cfg.cloudFast !== false, onChange: (v) => patch({ cloudFast: v }) }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '理解时先思考（更细，慢 4–5 倍）'),
            h(Switch, { on: cfg.cloudThink === true, onChange: (v) => patch({ cloudThink: v }) }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '云端失败回退本地'),
            h(Switch, { on: cfg.cloudFallbackLocal !== false, onChange: (v) => patch({ cloudFallbackLocal: v }) }),
          ),
        ),

        h(
          'div',
          { style: box },
          h('p', { style: sectionTitle }, '额度'),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '开启额度管理'),
            h(Switch, { on: cfg.quotaEnabled === true, onChange: (v) => patch({ quotaEnabled: v }) }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '每天云端次数上限'),
            h(Text, { value: String(cfg.quotaDailyCalls ?? 20), onSave: (v) => patch({ quotaDailyCalls: Number(v) || 0 }) }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '每天云端音频秒数上限'),
            h(Text, {
              value: String(cfg.quotaDailySeconds ?? 300),
              onSave: (v) => patch({ quotaDailySeconds: Number(v) || 0 }),
            }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '用完之后'),
            h(Select, {
              value: cfg.quotaOnExceed || 'local',
              options: [
                { value: 'local', label: '降级用本地' },
                { value: 'reject', label: '直接拒绝' },
              ],
              onSave: (v) => patch({ quotaOnExceed: v }),
            }),
          ),
        ),

        h(
          'div',
          { style: box },
          h('p', { style: sectionTitle }, '本机接口与其他'),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '开着 HTTP 接口（给聊天桥接用）'),
            h(Switch, { on: cfg.serverEnabled !== false, onChange: (v) => patch({ serverEnabled: v }) }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, '端口'),
            h(Text, { value: String(cfg.serverPort ?? 8771), onSave: (v) => patch({ serverPort: Number(v) || 8771 }) }),
          ),
          h(
            'div',
            { style: rowStyle },
            h('span', { style: labelStyle }, 'B站 cookie'),
            h(Text, {
              value: cfg.biliCookie,
              placeholder: '留空自动读 SurfCore 的登录态',
              onSave: (v) => patch({ biliCookie: v }),
            }),
          ),
          h(
            'div',
            { style: { padding: '7px 0' } },
            h('div', { style: labelStyle }, '同音字修正（一行一条，例如 本鲸=本亲|本金）'),
            h('textarea', {
              defaultValue: cfg.corrections || '',
              onBlur: (e) => patch({ corrections: e.target.value }),
              rows: 3,
              style: { ...inputStyle, width: '100%', marginTop: 6, fontFamily: 'inherit' },
            }),
          ),
          h(
            'p',
            { style: hint },
            '改了「本机接口」的开关或端口要重启 DSH 才生效；其他选项保存即生效。',
          ),
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const slots = (typeof ctx.get === 'function' ? ctx.get('slots') : undefined) || ctx.slots
        if (!slots) return
        slots.inject('settings.section', () =>
          slots.register({ name: 'settings.section', id: 'fish-ears', order: 41, label: '小鱼耳朵' }, () => h(Panel)),
        )
      },
    }
  },
})
