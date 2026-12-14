// "Assistant" page: chat with Claude, with the context the user ticks
const React = require('react')
const { MainPage } = require('vortex-api')
const assistant = require('./assistant')

const h = React.createElement
const SOURCES = [
  ['mods', 'Enabled mods and load order'],
  ['vortexLog', 'End of vortex.log'],
  ['gameLog', 'End of the latest game log (Saved Games)']
]
const fit = { height: 'auto', flex: '0 0 auto' }

// deps: { settings, mods(), readLog(key) }
function Page ({ deps }) {
  const links = assistant.feedbackLinks()
  const [config, setConfig] = React.useState({ provider: 'anthropic', baseUrl: assistant.PROVIDERS.anthropic.baseUrl, apiKey: '', model: assistant.DEFAULT_MODEL })
  const [sources, setSources] = React.useState({ mods: true, vortexLog: false, gameLog: false })
  const [history, setHistory] = React.useState([])
  const [draft, setDraft] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const mounted = React.useRef(true)

  React.useEffect(() => {
    mounted.current = true
    deps.settings.load().then(loaded => { if (mounted.current) setConfig(loaded) },
      err => setError(err.message))
    return () => { mounted.current = false }
  }, [])

  const save = async () => {
    try {
      await deps.settings.save(config)
      setNotice(deps.settings.encrypted
        ? 'Saved. The key is encrypted with your system keychain.'
        : 'Saved. This system offers no encryption: the key is stored as plain text in the Vortex data folder.')
    } catch (err) { setError(err.message) }
  }
  // `use` overrides the ticked sources for one-click analyses
  const send = async (message, use, label) => {
    const text = (message === undefined ? draft : message).trim()
    if (!text || busy) return
    const active = use || sources
    const next = [...history, { role: 'user', content: text, label }]
    setHistory(next); if (message === undefined) setDraft(''); setBusy(true); setError('')
    try {
      const mods = active.mods ? await deps.mods() : []
      const context = await assistant.buildContext({ sources: active, mods, readLog: deps.readLog })
      const answer = await assistant.ask({ provider: config.provider, baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model, history: next, context })
      if (mounted.current) setHistory([...next, { role: 'assistant', content: answer || '(empty answer)' }])
    } catch (err) {
      if (mounted.current) setError(err.message)
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  const bubble = (entry, i) => h('div', {
    key: i,
    className: entry.role === 'user' ? 'well well-sm' : 'panel panel-default',
    style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', padding: 10, margin: '8px 0', ...fit }
  }, entry.label || entry.content)

  return h(MainPage, null,
    h(MainPage.Header, null, h('h3', null, 'Assistant (prototype)')),
    h(MainPage.Body, null,
      h('div', { style: { maxWidth: 900, ...fit } },
        h('p', null, 'Pick an analysis and the assistant reads what it needs, or ask your own question. Your API key is saved on this PC only. When you click, the mod list and log excerpts that analysis uses (user name removed from paths) are sent over the internet to the AI provider at the base URL in Settings (Anthropic by default) with your key, and nothing else is sent. Nothing is sent before you click.'),
        h('details', { open: !config.apiKey, style: { marginBottom: 12 } },
          h('summary', null, 'Settings'),
          h('label', { style: { display: 'block' } }, 'API format',
            h('select', { className: 'form-control', value: config.provider, onChange: e => { const provider = e.target.value; setConfig({ ...config, provider, baseUrl: assistant.PROVIDERS[provider].baseUrl, model: assistant.PROVIDERS[provider].model }) } },
              h('option', { value: 'anthropic' }, 'Anthropic (Messages API)'),
              h('option', { value: 'openai' }, 'OpenAI-compatible (OpenRouter, Ollama, LM Studio...)'))),
          h('label', { style: { display: 'block' } }, 'Base URL',
            h('input', { type: 'text', className: 'form-control', value: config.baseUrl, onChange: e => setConfig({ ...config, baseUrl: e.target.value }) })),
          h('label', { style: { display: 'block' } }, 'API key',
            h('input', { type: 'password', className: 'form-control', autoComplete: 'off', value: config.apiKey, onChange: e => setConfig({ ...config, apiKey: e.target.value }) })),
          h('label', { style: { display: 'block' } }, 'Model',
            h('input', { type: 'text', className: 'form-control', list: 'stalker-cs-models', value: config.model, onChange: e => setConfig({ ...config, model: e.target.value }) })),
          h('datalist', { id: 'stalker-cs-models' }, ...(assistant.SUGGESTED_MODELS[config.provider] || []).map(m => h('option', { key: m, value: m }))),
          h('button', { className: 'btn btn-default', style: { marginTop: 8 }, onClick: save }, 'Save')),
        h('div', { style: { marginBottom: 12, ...fit } },
          h('strong', { style: { display: 'block', marginBottom: 6 } }, 'One-click analysis'),
          ...assistant.PRESETS.map(preset => h('button', { key: preset.id, className: 'btn btn-default', style: { marginRight: 8, marginBottom: 8 }, disabled: busy || !config.apiKey && !/^http:/.test(config.baseUrl), title: `Sends: ${preset.hint}`, onClick: () => send(preset.prompt, preset.sources, preset.label) }, preset.label, h('small', { style: { display: 'block', opacity: 0.7 } }, preset.hint)))),
        h('div', { className: 'well well-sm', style: fit },
          h('strong', null, 'Context sent with your own questions'),
          ...SOURCES.map(([key, label]) => h('div', { key },
            h('label', null, h('input', { type: 'checkbox', checked: sources[key], onChange: e => setSources({ ...sources, [key]: e.target.checked }) }), ' ' + label)))),
        ...history.map(bubble),
        busy ? h('p', { role: 'status' }, 'Claude is thinking…') : null,
        error ? h('p', { role: 'alert', className: 'text-danger' }, error) : null,
        notice ? h('p', { role: 'status' }, notice) : null,
        h('textarea', { className: 'form-control', rows: 3, value: draft, placeholder: 'Or ask your own question, e.g. does this weapon pack work with Enhanced Edition?', onChange: e => setDraft(e.target.value), onKeyDown: e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send() } }),
        h('p', { style: { marginTop: 16, opacity: 0.8 }, className: 'text-muted' },
          'This assistant is an experiment. Is it useful to you? ',
          h('a', { href: '#', onClick: e => { e.preventDefault(); deps.open(links.feedback) } }, 'Tell us on GitHub'),
          ' or ',
          h('a', { href: '#', onClick: e => { e.preventDefault(); deps.open(links.bug) } }, 'report a bug on GitHub'), '.'),
        h('div', { style: { marginTop: 8 } },
          h('button', { className: 'btn btn-primary', style: { marginRight: 8 }, disabled: busy || !draft.trim(), onClick: () => send() }, 'Ask (Ctrl+Enter)'),
          h('button', { className: 'btn btn-default', disabled: busy || history.length === 0, onClick: () => setHistory([]) }, 'New chat')))))
}

module.exports = Page
