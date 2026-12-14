// Assistant prototype: ask Claude about your setup. Plain Node, no Vortex imports,
// so it is testable offline. The user brings their own Anthropic API key; none is
// shipped, and nothing leaves the PC until they press Send.
const os = require('os')
const path = require('path')
const https = require('https')

const DEFAULT_MODEL = 'claude-haiku-5-5'
const API_VERSION = '2023-06-01'
const MAX_LOG_BYTES = 12 * 1024
const MAX_MODS = 300
const MAX_HISTORY = 20
const SETTINGS_FILE = 'stalker-cs-assistant.json'

const SYSTEM_PROMPT = [
  'You are the modding assistant built into the Vortex extension for S.T.A.L.K.E.R.: Clear Sky Enhanced Edition.',
  'You help players diagnose crashes at startup or on level load, mod conflicts (loose gamedata files, .db/.xdb archives, .ltx config merges),',
  'wrong install layouts, and mods made for the original Clear Sky that may not work on Enhanced Edition.',
  'Use only the context supplied (mod list, log excerpts). If it is not enough, say what else you need instead of guessing.',
  'Be concise, answer in the language the user writes in, and give concrete steps. Never ask for the API key.'
].join(' ')

// Hide the Windows/Unix user name in paths before anything is sent.
function redact (text, home = os.homedir()) {
  let out = String(text)
  for (const variant of new Set([home, home.replace(/\\/g, '/'), home.replace(/\//g, '\\')])) {
    if (variant) out = out.split(variant).join('~')
  }
  return out
    .replace(/([A-Za-z]:[\\/]Users[\\/])[^\\/\s"']+/gi, '$1<user>')
    .replace(/\/home\/[^/\s"']+/g, '/home/<user>')
}

function tail (text, maxBytes = MAX_LOG_BYTES) {
  const buffer = Buffer.from(String(text), 'utf8')
  if (buffer.length <= maxBytes) return String(text)
  return '[...truncated...]\n' + buffer.subarray(buffer.length - maxBytes).toString('utf8')
}

// sources: { mods, vortexLog, gameLog } booleans ticked by the user.
// mods: [{ name, classic }] of the enabled mods, load order. readLog(key) -> text | undefined.
async function buildContext ({ sources, mods = [], readLog }) {
  const parts = []
  if (sources.mods) {
    const list = mods.slice(0, MAX_MODS)
    parts.push(`## Enabled mods, in load order (${mods.length})\n` + (list.length
      ? list.map((mod, i) => `${i + 1}. ${mod.name}${mod.classic ? ' [made for original Clear Sky]' : ''}`).join('\n')
      : '(none)'))
  }
  for (const [key, title] of [['vortexLog', 'Vortex log (end)'], ['gameLog', 'Game log (end)']]) {
    if (!sources[key]) continue
    const text = await readLog(key)
    parts.push(`## ${title}\n` + (text ? '```\n' + redact(tail(text)) + '\n```' : '(not found)'))
  }
  return parts.join('\n\n')
}

function buildRequest ({ model = DEFAULT_MODEL, history, context }) {
  return {
    model,
    max_tokens: 2048,
    system: context ? `${SYSTEM_PROMPT}\n\n# Context supplied by the user\n${context}` : SYSTEM_PROMPT,
    messages: history.slice(-MAX_HISTORY).map(({ role, content }) => ({ role, content }))
  }
}

// Providers: 'anthropic' (Messages API) or 'openai' (Chat Completions, as served by
// OpenRouter, Ollama, LM Studio, vLLM...). baseUrl is the API root, e.g.
// https://openrouter.ai/api/v1 ; the endpoint path is appended here.
const PROVIDERS = {
  anthropic: { baseUrl: 'https://api.anthropic.com', path: '/v1/messages', model: DEFAULT_MODEL },
  openai: { baseUrl: 'https://openrouter.ai/api/v1', path: '/chat/completions', model: 'anthropic/claude-haiku-5-5' }
}

// Suggestions only: the model field stays free text
const SUGGESTED_MODELS = {
  anthropic: ['claude-haiku-5-5', 'claude-sonnet-5-5'],
  openai: ['anthropic/claude-haiku-5-5', 'openai/gpt-5.6-luna']
}

function endpoint (provider, baseUrl) {
  const spec = PROVIDERS[provider]
  if (!spec) throw new Error(`Unknown API format: ${provider}`)
  let url
  try { url = new URL((baseUrl || spec.baseUrl).trim().replace(/\/+$/, '') + spec.path) } catch (err) { throw new Error('The API base URL is not valid.') }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error('The API base URL must use https (http is only allowed for localhost).')
  }
  return url
}

function buildBody ({ provider = 'anthropic', model, history, context }) {
  const request = buildRequest({ model: model || PROVIDERS[provider].model, history, context })
  if (provider === 'anthropic') return request
  const { system, messages, ...rest } = request
  return { ...rest, messages: [{ role: 'system', content: system }, ...messages] }
}

// Node http(s) rather than fetch: no CORS, and it always exists in Vortex's Electron.
function post (url, headers, body) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body)
    const client = url.protocol === 'http:' ? require('http') : https
    const request = client.request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers },
      timeout: 60000
    }, response => {
      const chunks = []
      response.on('data', chunk => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString('utf8') }))
    })
    request.on('timeout', () => request.destroy(new Error('The request to the API timed out.')))
    request.on('error', reject)
    request.end(payload)
  })
}

function parseAnswer (provider, data) {
  if (provider === 'anthropic') {
    return (data.content || []).filter(block => block.type === 'text').map(block => block.text).join('\n').trim()
  }
  const content = data.choices?.[0]?.message?.content
  return (Array.isArray(content) ? content.map(part => part.text || '').join('\n') : content || '').trim()
}

async function ask ({ provider = 'anthropic', baseUrl, apiKey, model, history, context, send = post }) {
  const url = endpoint(provider, baseUrl)
  if (!apiKey && !(url.protocol === 'http:')) throw new Error('Add your API key first.')
  const headers = provider === 'anthropic'
    ? { 'x-api-key': apiKey, 'anthropic-version': API_VERSION }
    : (apiKey ? { authorization: `Bearer ${apiKey}` } : {})
  const { status, body } = await send(url, headers, buildBody({ provider, model, history, context }))
  let data
  try { data = JSON.parse(body) } catch (err) { throw new Error(`Unexpected response from ${url.host} (HTTP ${status}).`) }
  if (status >= 400) {
    const detail = data?.error?.message || (typeof data?.error === 'string' ? data.error : 'unknown error')
    throw new Error(status === 401
      ? 'The API key was rejected (HTTP 401). Check it in the settings.'
      : `API error from ${url.host} (HTTP ${status}): ${detail}`)
  }
  return parseAnswer(provider, data)
}

// Key file in Vortex's user data folder; encrypted with the OS keychain when Electron offers it.
function settingsStore (fs, directory, safeStorage) {
  const file = path.join(directory, SETTINGS_FILE)
  const encrypt = safeStorage?.isEncryptionAvailable?.() === true
  return {
    encrypted: encrypt,
    async load () {
      try {
        const data = JSON.parse(await fs.readFile(file, 'utf8'))
        const apiKey = !data.apiKey ? ''
          : data.encrypted ? safeStorage.decryptString(Buffer.from(data.apiKey, 'base64')) : data.apiKey
        const provider = PROVIDERS[data.provider] ? data.provider : 'anthropic'
        return { provider, baseUrl: data.baseUrl || PROVIDERS[provider].baseUrl, apiKey, model: data.model || PROVIDERS[provider].model }
      } catch (err) {
        if (err.code === 'ENOENT') return { provider: 'anthropic', baseUrl: PROVIDERS.anthropic.baseUrl, apiKey: '', model: DEFAULT_MODEL }
        throw err
      }
    },
    async save ({ provider, baseUrl, apiKey, model }) {
      const stored = apiKey && encrypt ? safeStorage.encryptString(apiKey).toString('base64') : apiKey
      await fs.writeFile(file, JSON.stringify({ provider, baseUrl, apiKey: stored, encrypted: Boolean(apiKey && encrypt), model }), 'utf8')
    }
  }
}

module.exports = { SUGGESTED_MODELS, ask, buildBody, endpoint, PROVIDERS, buildContext, buildRequest, settingsStore, redact, tail, DEFAULT_MODEL, SYSTEM_PROMPT }
