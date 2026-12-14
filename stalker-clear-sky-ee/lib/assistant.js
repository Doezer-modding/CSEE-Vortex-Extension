// Assistant prototype: ask Claude about your setup. Plain Node, no Vortex imports,
// so it is testable offline. The user brings their own Anthropic API key; none is
// shipped, and nothing leaves the PC until they press Send.
const os = require('os')
const path = require('path')
const https = require('https')

const DEFAULT_MODEL = 'claude-sonnet-5-5'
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

// Node https rather than fetch: no CORS, and it always exists in Vortex's Electron.
function httpsPost (body, apiKey) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body)
    const request = https.request({
      host: 'api.anthropic.com',
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(payload),
        'x-api-key': apiKey,
        'anthropic-version': API_VERSION
      },
      timeout: 60000
    }, response => {
      const chunks = []
      response.on('data', chunk => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString('utf8') }))
    })
    request.on('timeout', () => request.destroy(new Error('The request to the Claude API timed out.')))
    request.on('error', reject)
    request.end(payload)
  })
}

async function ask ({ apiKey, model, history, context, post = httpsPost }) {
  if (!apiKey) throw new Error('Add your Anthropic API key first.')
  const { status, body } = await post(buildRequest({ model, history, context }), apiKey)
  let data
  try { data = JSON.parse(body) } catch (err) { throw new Error(`Unexpected response from the Claude API (HTTP ${status}).`) }
  if (status >= 400) {
    throw new Error(status === 401
      ? 'The API key was rejected (HTTP 401). Check it in the settings.'
      : `Claude API error (HTTP ${status}): ${data?.error?.message || 'unknown error'}`)
  }
  return (data.content || []).filter(block => block.type === 'text').map(block => block.text).join('\n').trim()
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
        return { apiKey, model: data.model || DEFAULT_MODEL }
      } catch (err) {
        if (err.code === 'ENOENT') return { apiKey: '', model: DEFAULT_MODEL }
        throw err
      }
    },
    async save ({ apiKey, model }) {
      const stored = apiKey && encrypt ? safeStorage.encryptString(apiKey).toString('base64') : apiKey
      await fs.writeFile(file, JSON.stringify({ apiKey: stored, encrypted: Boolean(apiKey && encrypt), model: model || DEFAULT_MODEL }), 'utf8')
    }
  }
}

module.exports = { ask, buildContext, buildRequest, settingsStore, redact, tail, DEFAULT_MODEL, SYSTEM_PROMPT }
