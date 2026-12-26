// Hooks the .ltx and .script merges into Vortex's deployment. Off until the user turns them on.
const path = require('path')
const fsp = require('fs').promises
const { log, selectors, util } = require('vortex-api')
const { analyze, lineItems, mergeRules, olderThan, openChoices, originals } = require('./conflicts')
const ltx = require('./ltx')
const script = require('./script')
const snapshot = require('./classic')

function create (api, gameId, classicId) {
  // what the next deployment will merge: slash path -> relative path
  let plan = new Map()
  // mod folder -> mod, and the date of the game's data, as of that plan
  let byFolder = new Map()
  // slash path -> the saved choices that still apply
  let chosen = new Map()
  let dataTime
  const userDir = () => path.join(util.getVortexPath('userData'), gameId)
  const settingsFile = () => path.join(userDir(), 'merge-settings.json')
  const baseDir = () => path.join(userDir(), 'originals')
  // enabled: merge .ltx files; scripts: merge .script files
  // choices: clashing values; lines: keep or drop per line; origins: 'classic' or 'ee' per mod
  let settings = { enabled: false, scripts: false, choices: {}, lines: {}, origins: {} }

  // null when the fingerprint file is missing: nothing is skipped then
  const classic = snapshot.load()

  async function load () {
    try {
      settings = { ...settings, ...JSON.parse(await fsp.readFile(settingsFile(), 'utf8')) }
    } catch (err) {
      if (err.code !== 'ENOENT') log('warn', 'STALKER merge settings unreadable', err.message)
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
    return (await util.sortMods(gameId, enabled, api)).map(mod => {
      const detected = snapshot.fromClassic(mod, state, classicId)
      const origin = settings.origins[mod.id]
      return {
        id: mod.id,
        name: util.renderModName(mod) || mod.id,
        dir: path.join(staging, mod.installationPath),
        detected,
        classic: origin ? origin === 'classic' : detected
      }
    })
  }

  // When the game's files last changed, to spot mods made before an update
  const gameTime = () => fsp.stat(path.join(gameDir(), 'resources', 'configs.db'))
    .then(stat => stat.mtimeMs, () => undefined)

  const gameDir = () => api.getState().settings.gameMode.discovered[gameId]?.path

  // Runs before each deployment: copies out the originals of the files to merge
  async function prepare (profileId) {
    await load()
    const mods = await enabledMods(profileId)
    if (mods === null) return
    plan = new Map()
    chosen = new Map()
    // Vortex only clears its merged folder when there is something to merge, so
    // without this the last result stays deployed after its mods are disabled
    await fsp.rm(path.join(selectors.installPathForGame(api.getState(), gameId), '__merged'),
      { recursive: true, force: true })
    if (!settings.enabled && !settings.scripts) return
    byFolder = new Map(mods.map(mod => [path.basename(mod.dir).toLowerCase(), mod]))
    dataTime = await gameTime()
    const archive = originals(gameDir())
    const wanted = file => file.file.endsWith('.script') ? settings.scripts : settings.enabled
    try {
      const files = await analyze(mods, archive, classic, { gameTime: dataTime, lines: settings.lines, scripts: settings.scripts })
      for (const file of files.filter(f => f.merge && wanted(f))) {
        const target = path.join(baseDir(), file.rel)
        await fsp.mkdir(path.dirname(target), { recursive: true })
        await fsp.writeFile(target, archive.read(file.file))
        plan.set(file.file, file.rel)
        chosen.set(file.file, openChoices(file.settings, settings.choices[file.file]))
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
    let merged, original, mod
    try {
      [merged, original, mod] = await Promise.all(
        [target, path.join(baseDir(), rel), filePath].map(file => fsp.readFile(file, 'latin1')))
    } catch (err) {
      // the mod was removed while the deployment ran: leave its file out
      if (err.code !== 'ENOENT') throw err
      log('warn', 'STALKER merge skipped a missing file', { file: filePath })
      return
    }
    let result
    try {
      if (key.endsWith('.script')) {
        result = script.mergeInto(merged, original, mod)
        if (result === null) throw new Error('mods change the same lines')
      } else {
        const folder = path.relative(selectors.installPathForGame(api.getState(), gameId), filePath)
          .split(path.sep)[0].toLowerCase()
        const rules = mergeRules(lineItems(original, mod, classic?.(key),
          byFolder.get(folder) || { classic: false }, await olderThan(filePath, dataTime), settings.lines[key]))
        result = ltx.mergeInto(merged, original, mod, chosen.get(key), rules.skip, rules.drop)
      }
    } catch (err) {
      // never block a deployment: behave as if the files were not merged
      log('warn', 'STALKER merge failed, using the mod file as is', { file: key, error: err.message })
      result = mod
    }
    await fsp.writeFile(target, result, 'latin1')
  }

  // Vortex reads its conflict ignore list once, so this is the setting as it was at startup
  let hidden = false
  let hiddenScripts = false
  try {
    const saved = JSON.parse(require('fs').readFileSync(settingsFile(), 'utf8'))
    hidden = saved.enabled === true
    hiddenScripts = saved.scripts === true
  } catch (err) {
    // no settings saved yet: keep Vortex's warnings
  }

  return { gameId, hidden, hiddenScripts, prepare, test, merge, load, save, enabledMods, gameDir, gameTime, classic, get settings () { return settings } }
}

module.exports = { create }
