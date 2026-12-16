const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const Module = require('module')
const assistant = require('../lib/assistant')

// paths are stripped of the user name; logs are cut to their end
assert.strictEqual(assistant.redact('{"p":"c:\\\\users\\\\jane\\\\x"}', 'C:\\Users\\Jane'), '{"p":"c:\\\\users\\\\<user>\\\\x"}')
assert.strictEqual(assistant.redact('C:\\\\Users\\\\Jane\\\\x', 'C:\\Users\\Jane'), '~\\\\x')
assert.strictEqual(assistant.redact('C:\\Users\\Vincent\\Saved Games\\x.log', 'C:\\Users\\Vincent'), '~\\Saved Games\\x.log')
assert.ok(!assistant.redact('D:\\Users\\Bob\\a', 'C:\\Users\\Vincent').includes('Bob'))
assert.ok(assistant.tail('a'.repeat(50000)).length < 13000)
assert.ok(assistant.tail('short') === 'short')

async function main () {
  // feedback links: GitHub issues with a prefilled title and label
  const links = assistant.feedbackLinks()
  assert.ok(links.feedback.startsWith('https://github.com/Doezer-modding/CSEE-Vortex-Extension/issues/new?title=Assistant%20feedback') && links.feedback.endsWith('labels=feedback'))
  assert.ok(links.bug.endsWith('labels=bug'))
  // preview shows the exact body and never the full key
  const shown = assistant.preview({ provider: 'openai', baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk-or-SECRETSECRET', model: 'm', history: [{ role: 'user', content: 'q' }], context: 'CTX' })
  assert.strictEqual(shown.host, 'openrouter.ai')
  assert.ok(shown.text.includes('CTX') && shown.text.includes('"q"'))
  assert.ok(!JSON.stringify(shown).includes('SECRETSECRET') && shown.headers.authorization.includes('sk-o'))
  assert.deepStrictEqual(JSON.parse(shown.text), assistant.buildBody({ provider: 'openai', model: 'm', history: [{ role: 'user', content: 'q' }], context: 'CTX' }))
  // model list: right URL per format, key only where it exists, sorted and de-duplicated
  let listed
  const fetchWith = body => async (url, headers) => { listed = { url: url.href, headers }; return { status: 200, body: JSON.stringify(body) } }
  assert.deepStrictEqual(await assistant.listModels({ apiKey: 'k', fetch: fetchWith({ data: [{ id: 'claude-b' }, { id: 'claude-a' }, { id: 'claude-a' }] }) }), ['claude-a', 'claude-b'])
  assert.strictEqual(listed.url, 'https://api.anthropic.com/v1/models?limit=1000')
  assert.strictEqual(listed.headers['x-api-key'], 'k')
  assert.deepStrictEqual(await assistant.listModels({ provider: 'openai', baseUrl: 'https://openrouter.ai/api/v1', fetch: fetchWith({ data: [{ id: 'z/m' }, { id: 'a/m' }] }) }), ['a/m', 'z/m'])
  assert.strictEqual(listed.url, 'https://openrouter.ai/api/v1/models')
  assert.deepStrictEqual(listed.headers, {})
  await assistant.listModels({ provider: 'openai', baseUrl: 'http://localhost:11434/v1', apiKey: 'x', fetch: fetchWith({ data: [{ id: 'llama3' }] }) })
  assert.strictEqual(listed.url, 'http://localhost:11434/v1/models')
  assert.strictEqual(listed.headers.authorization, 'Bearer x')
  const refusing = (status, body) => assistant.listModels({ apiKey: 'k', fetch: async () => ({ status, body }) })
  await assert.rejects(refusing(401, '{"error":{"message":"no"}}'), /needs a valid API key/)
  await assert.rejects(refusing(500, '{"error":"boom"}'), /HTTP 500.*boom/)
  await assert.rejects(refusing(200, 'html'), /did not return a model list/)
  await assert.rejects(refusing(200, '{"data":[]}'), /empty/)
  // presets: every analysis has a prompt and only reads what it declares
  assert.deepStrictEqual(assistant.PRESETS.map(p => p.id), ['crash', 'mods', 'log', 'vortex'])
  for (const preset of assistant.PRESETS) {
    assert.ok(preset.prompt.length > 50 && preset.label && preset.hint)
    assert.deepStrictEqual(Object.keys(preset.sources).sort(), ['gameLog', 'mods', 'vortexLog'])
  }
  const crash = assistant.PRESETS.find(p => p.id === 'crash')
  const readByCrash = []
  await assistant.buildContext({ sources: crash.sources, mods: [], readLog: async key => { readByCrash.push(key) } })
  assert.deepStrictEqual(readByCrash, ['vortexLog', 'gameLog'])
  assert.deepStrictEqual(assistant.PRESETS.find(p => p.id === 'mods').sources, { mods: true, vortexLog: false, gameLog: false })

  // only ticked sources are read
  const read = []
  const readLog = async key => { read.push(key); return 'crash at C:\\Users\\Vincent\\x' }
  const mods = [{ name: 'Weapons', classic: true }, { name: 'Sounds', classic: false }]
  const context = await assistant.buildContext({ sources: { mods: true, vortexLog: true, gameLog: false }, mods, readLog })
  assert.deepStrictEqual(read, ['vortexLog'])
  assert.ok(context.includes('1. Weapons [made for original Clear Sky]') && context.includes('2. Sounds'))
  assert.ok(!context.includes('Vincent'))
  assert.strictEqual(await assistant.buildContext({ sources: {}, mods, readLog }), '')
  const quiet = await assistant.buildContext({ sources: { vortexLog: true }, readLog: async () => 'x [DEBG] noise\nx [WARN] kept' })
  assert.ok(quiet.includes('kept') && !quiet.includes('noise'))

  // request shape: current model, history window, context in the system prompt
  const history = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: String(i), extra: 1 }))
  const request = assistant.buildRequest({ history, context: 'CTX' })
  assert.strictEqual(request.model, 'claude-haiku-5-5')
  assert.strictEqual(request.messages.length, 20)
  assert.deepStrictEqual(Object.keys(request.messages[0]), ['role', 'content'])
  assert.ok(request.system.includes('CTX'))

  // Anthropic call: key goes to the sender only, errors are readable
  let seen
  const reply = await assistant.ask({ apiKey: 'k', history: [{ role: 'user', content: 'hi' }], context: 'C', send: async (url, headers, body) => {
    seen = { url, headers, body }
    return { status: 200, body: JSON.stringify({ content: [{ type: 'text', text: 'one' }, { type: 'text', text: 'two' }] }) }
  } })
  assert.strictEqual(reply, 'one\ntwo')
  assert.strictEqual(seen.url.href, 'https://api.anthropic.com/v1/messages')
  assert.strictEqual(seen.headers['x-api-key'], 'k')
  assert.ok(!JSON.stringify(seen.body).includes('"k"') && seen.body.system.includes('C'))
  const failing = (status, extra = {}) => assistant.ask({ apiKey: 'k', history: [], ...extra, send: async () => ({ status, body: '{"error":{"message":"bad"}}' }) })
  await assert.rejects(failing(401), /rejected/)
  await assert.rejects(failing(529), /HTTP 529.*bad/)
  await assert.rejects(assistant.ask({ history: [] }), /API key/)

  // OpenAI-compatible call (OpenRouter): custom base URL, bearer key, system message first
  const router = await assistant.ask({ provider: 'openai', baseUrl: 'https://openrouter.ai/api/v1/', apiKey: 'or', history: [{ role: 'user', content: 'hi' }], context: 'C', send: async (url, headers, body) => {
    seen = { url, headers, body }
    return { status: 200, body: JSON.stringify({ choices: [{ message: { content: 'hello' } }] }) }
  } })
  assert.strictEqual(router, 'hello')
  assert.strictEqual(seen.url.href, 'https://openrouter.ai/api/v1/chat/completions')
  assert.strictEqual(seen.headers.authorization, 'Bearer or')
  assert.deepStrictEqual(seen.body.messages.map(m => m.role), ['system', 'user'])
  assert.strictEqual(seen.body.model, 'anthropic/claude-haiku-5-5')
  assert.ok(assistant.SUGGESTED_MODELS.openai.includes('openai/gpt-5.6-luna'))
  assert.ok(!('system' in seen.body))

  // base URL safety: https only, except a local server, which needs no key
  await assert.rejects(failing(200, { baseUrl: 'http://example.com' }), /https/)
  await assert.rejects(failing(200, { baseUrl: 'not a url' }), /not valid/)
  await assert.rejects(failing(200, { provider: 'x' }), /Unknown/)
  const local = await assistant.ask({ provider: 'openai', baseUrl: 'http://localhost:11434/v1', model: 'llama3', history: [], send: async (url, headers) => {
    assert.deepStrictEqual(headers, {})
    return { status: 200, body: JSON.stringify({ choices: [{ message: { content: [{ text: 'ok' }] } }] }) }
  } })
  assert.strictEqual(local, 'ok')

  // settings: plain without OS encryption, encrypted when offered
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-assistant-'))
  const plain = assistant.settingsStore(fs.promises, dir)
  assert.deepStrictEqual(await plain.load(), { provider: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: '', model: assistant.DEFAULT_MODEL })
  await plain.save({ provider: 'openai', baseUrl: 'https://x/v1', apiKey: 'sk-test', model: 'm' })
  assert.deepStrictEqual(await plain.load(), { provider: 'openai', baseUrl: 'https://x/v1', apiKey: 'sk-test', model: 'm' })
  const safe = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s.split('').reverse().join('')), decryptString: b => b.toString().split('').reverse().join('') }
  const secure = assistant.settingsStore(fs.promises, dir, safe)
  await secure.save({ provider: 'anthropic', apiKey: 'sk-test', model: 'm' })
  assert.ok(!fs.readFileSync(path.join(dir, 'stalker-cs-assistant.json'), 'utf8').includes('sk-test'))
  assert.strictEqual((await secure.load()).apiKey, 'sk-test')

  // the page renders and sends with a stand-in for React
  const states = []
  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: initial => { const i = states.length; states.push(initial); return [initial, v => { states[i] = v }] },
    useEffect: () => {},
    useRef: initial => ({ current: initial })
  }
  const mock = { MainPage: Object.assign('page', { Header: 'header', Body: 'body' }) }
  const load = Module._load
  Module._load = (name, ...rest) => name === 'react' ? React : name === 'vortex-api' ? mock : load(name, ...rest)
  const Page = require('../lib/assistantPage')
  Module._load = load
  const text = JSON.stringify(Page({ deps: { settings: plain, mods: async () => [], readLog: async () => '' } }))
  for (const expected of ['Assistant (prototype)', 'API key', 'Base URL', 'OpenAI-compatible', 'Enabled mods and load order', 'End of vortex.log', 'Ask (Ctrl+Enter)', 'One-click analysis', 'Diagnose a crash', 'Review my mod list', 'Explain the game log', 'Check Vortex problems', 'Exactly what is sent, and to whom', 'Review before sending', 'Refresh models from this URL', 'Tell us on GitHub', 'report a bug on GitHub']) {
    assert.ok(text.includes(expected), expected)
  }
}
main().then(() => console.log('ok'), err => { console.error(err); process.exit(1) })
