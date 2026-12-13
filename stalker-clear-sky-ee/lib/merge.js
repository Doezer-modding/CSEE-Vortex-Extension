// Hooks the .ltx merge into Vortex's deployment. Off until the user turns it on.
const path = require('path')
const fsp = require('fs').promises
const { log, selectors, util } = require('vortex-api')
const { analyze, originals } = require('./conflicts')
const ltx = require('./ltx')

function create (api, gameId, classicId) {
  // what the next deployment will merge: slash path -> relative path
  let plan = new Map()
  const userDir = () => path.join(util.getVortexPath('userData'), gameId)
  const settingsFile = () => path.join(userDir(), 'merge-settings.json')
  const baseDir = () => path.join(userDir(), 'originals')
  let settings = { enabled: false, choices: {} }

  async function load () {
    try {
      settings = { ...settings, ...JSON.parse(await fsp.readFile(settingsFile(), 'utf8')) }
    } catch (err) {
      if (err.code !== 'ENOENT') log('warn', 'Clear Sky merge settings unreadable', err.message)
    }
    return settings
  }

  async function save () {
    await fsp.mkdir(userDir(), { recursive: true })
    await fsp.writeFile(settingsFile(), JSON.stringify(settings, null, 2))
  }

  // Enabled mods of the active profile, in the order Vortex deploys them
  async function enabledMods (profileId) {
    const state = api.getState()
    const profile = state.persistent.profiles[profileId || selectors.activeProfile(state)?.id]
    if (!profile || profile.gameId !== gameId) return null
    const staging = selectors.installPathForGame(state, gameId)
    const enabled = Object.values(state.persistent.mods[gameId] || {})
      .filter(mod => profile.modState?.[mod.id]?.enabled && mod.installationPath)
    return (await util.sortMods(gameId, enabled, api)).map(mod => ({
      name: util.renderModName(mod) || mod.id,
      dir: path.join(staging, mod.installationPath),
      classic: mod.attributes?.downloadGame === classicId
    }))
  }

  const gameDir = () => api.getState().settings.gameMode.discovered[gameId]?.path

  // Runs before each deployment: copies out the originals of the files to merge
  async function prepare (profileId) {
    const mods = await enabledMods(profileId)
    if (mods === null) return
    plan = new Map()
    // Vortex only clears its merged folder when there is something to merge, so
    // without this the last result stays deployed after its mods are disabled
    await fsp.rm(path.join(selectors.installPathForGame(api.getState(), gameId), '__merged'),
      { recursive: true, force: true })
    await load()
    if (!settings.enabled) return
    const archive = originals(gameDir())
    try {
      for (const file of (await analyze(mods, archive)).filter(f => f.mergeable)) {
        const target = path.join(baseDir(), file.rel)
        await fsp.mkdir(path.dirname(target), { recursive: true })
        await fsp.writeFile(target, archive.read(file.file))
        plan.set(file.file, file.rel)
      }
    } finally {
      archive.close()
    }
  }

  // <staging>/<mod folder>/<rel> -> slash path of rel
  const relativeKey = file => path.relative(selectors.installPathForGame(api.getState(), gameId), file)
    .split(path.sep).slice(1).join('/').toLowerCase()

  function test (game) {
    if (game.id !== gameId || plan.size === 0) return undefined
    return {
      baseFiles: () => [...plan.values()].map(rel => ({ in: path.join(baseDir(), rel), out: rel })),
      filter: file => plan.has(relativeKey(file))
    }
  }

  // Vortex calls this once per mod, lowest priority first
  async function merge (filePath, mergeDir) {
    const key = relativeKey(filePath)
    const rel = plan.get(key)
    const target = path.join(mergeDir, rel)
    const [merged, original, mod] = await Promise.all(
      [target, path.join(baseDir(), rel), filePath].map(file => fsp.readFile(file, 'latin1')))
    let result
    try {
      result = ltx.mergeInto(merged, original, mod, settings.choices[key])
    } catch (err) {
      // never block a deployment: behave as if the files were not merged
      log('warn', 'Clear Sky merge failed, using the mod file as is', { file: key, error: err.message })
      result = mod
    }
    await fsp.writeFile(target, result, 'latin1')
  }

  // Vortex reads its conflict ignore list once, so this is the setting as it was at startup
  let hidden = false
  try {
    hidden = JSON.parse(require('fs').readFileSync(settingsFile(), 'utf8')).enabled === true
  } catch (err) {
    // no settings saved yet: keep Vortex's warnings
  }

  return { gameId, hidden, prepare, test, merge, load, save, enabledMods, gameDir, get settings () { return settings } }
}

module.exports = { create }
