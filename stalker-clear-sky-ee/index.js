// Vortex extension for the S.T.A.L.K.E.R. Enhanced Editions
const path = require('path')
const { copyFile, readFile, rename, stat, writeFile } = require('fs').promises
const { actions, fs, log, selectors, util } = require('vortex-api')
const merging = require('./lib/merge')
const { fromClassic } = require('./lib/classic')
const { register: registerLoadOrder } = require('./lib/loadOrder')
const manual = require('./lib/manual')
const assistant = require('./lib/assistant')
const scriptPatch = require('./lib/scriptPatch')
const GAME = require('./game')

const PAGE_ID = `stalker-${GAME.key}-conflicts`
const FILES_PAGE_ID = `stalker-${GAME.key}-unmanaged`
const ASSISTANT_PAGE_ID = `stalker-${GAME.key}-assistant`

const GAME_ID = GAME.id
const STEAMAPP_ID = GAME.steamId
const GOGAPP_ID = GAME.gogId
// Folders that sit directly in the game directory
const ROOT_DIRS = ['gamedata', 'bin']
// Folders that sit inside gamedata, for archives packed without it
const GAMEDATA_DIRS = ['anims', GAME.configDir, 'meshes', 'scripts', 'shaders', 'sounds', 'spawns', 'textures']
// Packed archives (.db, .db0, .xdb) and the folders fsgame reads them from
const DB_FILE = /\.x?db[0-9a-z]?$/i
const DB_DIRS = ['patches', 'resources', 'levels', 'localization', 'mp']
const FSGAME = GAME.fsgame
// Loose files are only read when this fsgame line is set like this
const GAME_DATA_LINE = '$game_data$ = true | true | $fs_root$ | gamedata\\'
const GAME_DATA_RE = /^[ \t]*\$game_data\$[ \t]*=[^\r\n]*/m
const RESHADE_URL = 'https://reshade.me'
const CLASSIC_ID = GAME.classicId
const SAVES_DIR = GAME.savesDir

function main (context) {
  const merger = merging.create(context.api, GAME_ID, CLASSIC_ID)
  context.registerGame({
    id: GAME_ID,
    name: GAME.name,
    mergeMods: true,
    queryPath: findGame,
    supportedTools: [],
    queryModPath: () => '.',
    logo: GAME.key === 'cop' ? undefined : 'gameart.png',
    executable: () => 'xrEngine.exe',
    requiredFiles: [FSGAME],
    setup: discovery => fs.ensureDirWritableAsync(discovery.path, () => Promise.resolve()),
    environment: {
      SteamAPPId: STEAMAPP_ID
    },
    details: {
      steamAppId: STEAMAPP_ID,
      gogAppId: GOGAPP_ID,
      compatibleDownloads: [CLASSIC_ID],
      // merged files are not conflicts; the Mod conflicts page lists them
      ignoreConflicts: [merger.hidden && '**/*.ltx', merger.hiddenScripts && '**/*.script'].filter(Boolean)
    }
  })
  context.registerInstaller(`stalker-${GAME.key}-ee-mod`, 25, testSupportedContent,
    (files, destinationPath) => installContent(context.api, files, destinationPath))
  context.registerAction('mod-icons', 300, 'open-ext', {}, 'Open game logs and saves',
    () => {
      util.opn(path.join(util.getVortexPath('home'), 'Saved Games', SAVES_DIR))
        .catch(err => context.api.showErrorNotification(
          'No logs or saves yet. Start the game once.', err, { allowReport: false }))
    },
    () => selectors.activeGameId(context.api.getState()) === GAME_ID)
  context.registerTableAttribute('mods', classicColumn(context.api, merger))
  context.registerTest(`stalker-${GAME.key}-gamedata`, 'gamemode-activated', () => checkGameData(context.api))
  context.registerMerge(merger.test, merger.merge, '')
  registerLoadOrder(context, GAME_ID)
  context.registerMainPage('conflict', 'Mod conflicts', props => require('./lib/page')(props), {
    id: PAGE_ID,
    group: 'per-game',
    visible: () => selectors.activeGameId(context.api.getState()) === GAME_ID,
    props: () => ({ api: context.api, merger })
  })
  context.registerMainPage('open-ext', 'Unmanaged files', manual.Page, {
    id: FILES_PAGE_ID,
    group: 'per-game',
    visible: () => selectors.activeGameId(context.api.getState()) === GAME_ID,
    props: () => ({ api: context.api, gameId: GAME_ID })
  })
  const assistantDeps = createAssistantDeps(context.api, merger)
  context.registerMainPage('chat', 'Assistant', props => require('./lib/assistantPage')(props), {
    id: ASSISTANT_PAGE_ID,
    group: 'per-game',
    visible: () => selectors.activeGameId(context.api.getState()) === GAME_ID,
    props: () => ({ deps: assistantDeps })
  })
  context.once(() => {
    // the column reads the "Made for" choices
    merger.load()
    const game = context.api.getState().settings.gameMode.discovered[GAME_ID]?.path
    if (game) {
      restoreFsgame(game).catch(err => log('warn', `${GAME.short}: could not restore ${FSGAME}`, err.message))
    }
    fixClassicOrigins(context.api)
    context.api.events.on('gamemode-activated', () => fixClassicOrigins(context.api))
    context.api.events.on('did-install-mod', gameId => gameId === GAME_ID && fixClassicOrigins(context.api))
    context.api.onAsync('will-deploy', profileId => merger.prepare(profileId)
      .catch(err => context.api.showErrorNotification(`${GAME.short}: files will not be merged`, err)))
    context.api.onAsync('did-deploy', (profileId, deployment) =>
      checkDeployment(context.api, profileId, deployment, merger.settings.enabled, merger.settings.origins)
        .catch(err => log('warn', `${GAME.short} deployment check failed`, err.message)))
  })
  return true
}

// An original-game archive added from disk is filed under Enhanced Edition, so Vortex asks the
// Enhanced Edition page for its updates and gets a 404. Point it at the original game's page.
function fixClassicOrigins (api) {
  const state = api.getState()
  const wrong = Object.values(state.persistent.mods[GAME_ID] || {})
    .filter(mod => mod.attributes?.downloadGame !== CLASSIC_ID && fromClassic(mod, state, CLASSIC_ID))
  for (const mod of wrong) api.store.dispatch(actions.setModAttribute(GAME_ID, mod.id, 'downloadGame', CLASSIC_ID))
  return wrong.map(mod => mod.id)
}

// What the Assistant page may read. Each source is only read when the user ticks it.
function createAssistantDeps (api, merger) {
  const userData = () => util.getVortexPath('userData')
  let safeStorage
  try { safeStorage = require('electron').safeStorage } catch (err) { safeStorage = undefined }
  return {
    open: url => util.opn(url).catch(err => log('warn', 'Could not open the feedback page', err.message)),
    settings: assistant.settingsStore(require('fs').promises, userData(), safeStorage),
    mods: async () => (await merger.load(), await merger.enabledMods() || []).map(mod => ({ name: mod.name, classic: mod.classic })),
    readLog: key => key === 'vortexLog'
      ? readFile(path.join(userData(), 'vortex.log'), 'utf8').catch(() => undefined)
      : latestGameLog(path.join(util.getVortexPath('home'), 'Saved Games', SAVES_DIR))
  }
}

// The newest xray.log and the newest engine report under the game's Saved Games folder
// (xrEngine keeps them per store). Each gets half of what is sent.
async function latestGameLog (root, depth = 3) {
  const { readdir, stat } = require('fs').promises
  const best = {}
  async function scan (dir, left) {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const file = path.join(dir, entry.name)
      if (entry.isDirectory()) { if (left > 0) await scan(file, left - 1) } else if (/\.log$/i.test(entry.name)) {
        const { mtimeMs } = await stat(file).catch(() => ({ mtimeMs: 0 }))
        const kind = /^xrengine/i.test(entry.name) ? 'report' : 'session'
        if (!best[kind] || mtimeMs > best[kind].mtimeMs) best[kind] = { name: entry.name, file, mtimeMs }
      }
    }
  }
  await scan(root, depth)
  const parts = []
  for (const log of Object.values(best).sort((a, b) => a.mtimeMs - b.mtimeMs)) {
    const text = await readFile(log.file, 'utf8').catch(() => undefined)
    if (text !== undefined) parts.push(`--- ${log.name}\n${assistant.tail(text, 5.5 * 1024)}`)
  }
  return parts.join('\n') || undefined
}

// Column in the mod list marking mods downloaded from the original game's page
// The "Made for" choice on the Mod conflicts page wins over what Vortex recorded
function isClassic (api, mod, origins = {}) {
  return origins[mod.id] ? origins[mod.id] === 'classic' : fromClassic(mod, api.getState(), CLASSIC_ID)
}

function classicColumn (api, merger) {
  const calc = mod => isClassic(api, mod, merger.settings.origins) ? `Original ${GAME.short}` : ''
  return {
    id: `stalker-${GAME.key}-classic`,
    name: 'Classic mod',
    description: `Made for the original ${GAME.short}, may not work on Enhanced Edition`,
    placement: 'table',
    position: 60,
    isDefaultVisible: true,
    isToggleable: true,
    isSortable: true,
    edit: {},
    condition: () => selectors.activeGameId(api.getState()) === GAME_ID,
    calc,
    customRenderer: mod => calc(mod)
      ? require('react').createElement('span', { className: 'label label-info' }, calc(mod))
      : null
  }
}

function findGame () {
  return util.GameStoreHelper.findByAppId([STEAMAPP_ID, GOGAPP_ID])
    .then(game => game.gamePath)
}

// Finds the shallowest folder in the archive that maps onto the game directory.
// Returns null when the layout is unknown or ambiguous (several variants).
function findLayout (files) {
  for (const [dirs, target] of [[ROOT_DIRS, ''], [GAMEDATA_DIRS, 'gamedata']]) {
    const found = []
    for (const file of files) {
      const parts = file.split(path.sep)
      // the last part is a file name (or empty for a directory entry), not a folder
      const idx = parts.slice(0, -1).findIndex(part => dirs.includes(part.toLowerCase()))
      if (idx !== -1) {
        found.push({ depth: idx, prefix: parts.slice(0, idx).map(part => part + path.sep).join('') })
      }
    }
    if (found.length > 0) {
      const depth = Math.min(...found.map(f => f.depth))
      const prefixes = new Set(found.filter(f => f.depth === depth).map(f => f.prefix))
      return prefixes.size === 1 ? { prefix: [...prefixes][0], target } : null
    }
  }
  return findDbLayout(files)
}

// Archives holding only packed files; loose ones go to patches
function findDbLayout (files) {
  const entries = []
  for (const file of files) {
    if (!DB_FILE.test(file) || path.basename(file).toLowerCase() === 'thumbs.db') continue
    const parts = file.split(path.sep)
    const idx = parts.slice(0, -1).findIndex(part => DB_DIRS.includes(part.toLowerCase()))
    const depth = idx === -1 ? parts.length - 1 : idx
    entries.push({
      prefix: parts.slice(0, depth).map(part => part + path.sep).join(''),
      target: idx === -1 ? 'patches' : '',
      dbOnly: true
    })
  }
  const unique = new Set(entries.map(e => e.prefix + '|' + e.target))
  return unique.size === 1 ? entries[0] : null
}

// Unsupported archives fall through to Vortex's own installers
function testSupportedContent (files, gameId) {
  const isFomod = files.some(file =>
    path.basename(file).toLowerCase() === 'moduleconfig.xml' &&
    path.basename(path.dirname(file)).toLowerCase() === 'fomod')
  return Promise.resolve({
    supported: gameId === GAME_ID && !isFomod && (isScriptPatch(files) || findLayout(files) !== null),
    requiredFiles: []
  })
}

function isScriptPatch (files) {
  return (GAME.key === 'cop' || GAME.key === 'soc') && files.includes(scriptPatch.MANIFEST)
}

// X-Ray text files that differ only in whitespace behave the same
async function readNormalized (file) {
  return (await readFile(file, 'latin1')).replace(/\s+/g, '')
}

// True when the mod's fsgame_cs.ltx changes nothing compared to the game's own
async function isStockFsgame (api, file) {
  try {
    const game = api.getState().settings.gameMode.discovered[GAME_ID].path
    const stock = path.join(game, FSGAME)
    // Vortex keeps the original aside once a mod has replaced it
    const original = await readNormalized(stock + '.vortex_backup').catch(() => readNormalized(stock))
    return original === await readNormalized(file)
  } catch (err) {
    return false
  }
}

async function installContent (api, files, destinationPath) {
  if (isScriptPatch(files)) {
    const gameDir = api.getState().settings.gameMode.discovered[GAME_ID]?.path
    return scriptPatch.install(files, destinationPath, gameDir, GAME)
  }
  const { prefix, target, dbOnly } = findLayout(files)
  const kept = []
  for (const file of files) {
    if (file.endsWith(path.sep) || !file.startsWith(prefix)) continue
    if (dbOnly && !DB_FILE.test(file)) continue
    if (path.basename(file).toLowerCase() === FSGAME &&
      await isStockFsgame(api, path.join(destinationPath, file))) continue
    kept.push(file)
  }
  const instructions = kept.map(file => ({
      type: 'copy',
      source: file,
      destination: path.join(target, file.slice(prefix.length))
    }))
  return { instructions }
}

// mods: [{ name, dir }]. Returns the .ltx and .script files that mods disagree on.
async function findClashes (mods) {
  const byFile = new Map()
  for (const mod of mods) {
    for (const file of await manual.walk(mod.dir)) {
      if (!/\.(ltx|script)$/i.test(file)) continue
      const key = file.toLowerCase()
      if (!byFile.has(key)) byFile.set(key, [])
      byFile.get(key).push({ name: mod.name, full: path.join(mod.dir, file) })
    }
  }
  const clashes = []
  for (const [file, owners] of byFile) {
    if (owners.length < 2) continue
    const contents = new Set(await Promise.all(owners.map(o => readNormalized(o.full))))
    if (contents.size > 1) clashes.push({ file, mods: owners.map(o => o.name) })
  }
  return clashes
}

const fields = line => line.split(';')[0].replace(/\s+/g, '').toLowerCase()

// True when fsgame_cs.ltx lets the game read the gamedata folder
function isGameDataEnabled (text) {
  const line = text.match(GAME_DATA_RE)
  return line !== null && fields(line[0]) === fields(GAME_DATA_LINE)
}

// Rewrites the line, or adds it, keeping a copy of the previous file
async function enableGameData (file) {
  const text = await readFile(file, 'latin1')
  await copyFile(file, file + '.bak')
  await writeFile(file, GAME_DATA_RE.test(text)
    ? text.replace(GAME_DATA_RE, () => GAME_DATA_LINE)
    : GAME_DATA_LINE + '\r\n' + text, 'latin1')
}

// When a merged fsgame is no longer deployed, Vortex deletes it without putting
// the game's own copy back from .vortex_backup, so the game has none left
async function restoreFsgame (game) {
  const file = path.join(game, FSGAME)
  const exists = f => stat(f).then(() => true, () => false)
  if (await exists(file) || !await exists(file + '.vortex_backup')) return
  await rename(file + '.vortex_backup', file)
  log('info', `${GAME.short}: restored the game's ${FSGAME}`)
}

// Health check: undefined when fine, otherwise a Vortex test result with a fix
async function checkGameData (api) {
  const state = api.getState()
  if (selectors.activeGameId(state) !== GAME_ID) return undefined
  const game = state.settings.gameMode.discovered[GAME_ID]?.path
  if (!game) return undefined
  const file = path.join(game, FSGAME)
  const text = await readFile(file, 'latin1').catch(() => null)
  if (text === null || isGameDataEnabled(text)) return undefined
  return {
    severity: 'warning',
    description: {
      short: 'The game is not reading the gamedata folder',
      long: `Mods will have no effect until this line in ${FSGAME} reads:\n\n${GAME_DATA_LINE}\n\n` +
        `The fix saves the current file as ${FSGAME}.bak.`
    },
    automaticFix: () => enableGameData(file)
  }
}

// Mods shipping a ReShade preset: an .ini at their root that lists techniques
async function findPresets (mods) {
  const names = []
  for (const mod of mods) {
    for (const file of await manual.walk(mod.dir)) {
      if (file.includes(path.sep) || !/\.ini$/i.test(file)) continue
      if (/^Techniques=/m.test(await readFile(path.join(mod.dir, file), 'latin1'))) {
        names.push(mod.name)
        break
      }
    }
  }
  return names
}

// Shows the warning, or clears an old one when there is nothing left to say
function warn (api, id, show, message, title, text, extra = []) {
  if (!show) return api.dismissNotification(id)
  api.sendNotification({
    id,
    type: 'warning',
    message,
    allowSuppress: true,
    actions: [{
      title: 'Details',
      action: () => api.showDialog('info', title, { text }, [{ label: 'Close' }])
    }, ...extra]
  })
}

async function checkDeployment (api, profileId, deployment, merging = false, origins = {}) {
  const state = api.getState()
  const profile = state.persistent.profiles[profileId]
  if (!profile || profile.gameId !== GAME_ID) return
  const staging = selectors.installPathForGame(state, GAME_ID)
  const mods = Object.values(state.persistent.mods[GAME_ID] || {})
    .filter(mod => profile.modState?.[mod.id]?.enabled && mod.installationPath)
    .map(mod => ({
      name: mod.attributes?.customFileName || mod.attributes?.name || mod.id,
      dir: path.join(staging, mod.installationPath),
      classic: isClassic(api, mod, origins)
    }))

  const classic = mods.filter(mod => mod.classic).map(mod => mod.name)
  warn(api, `stalker-${GAME.key}-classic-mods`, classic.length > 0,
    `${classic.length} mod(s) made for the original ${GAME.short}`, 'Mods for the original game',
    'These come from the original game\'s Nexus page and may not work on Enhanced Edition:\n\n' +
    classic.join('\n'))

  const game = state.settings.gameMode.discovered[GAME_ID]?.path
  if (game) {
    await restoreFsgame(game)
    const fsgame = await readFile(path.join(game, FSGAME), 'latin1').catch(() => null)
    warn(api, `stalker-${GAME.key}-gamedata-off`, fsgame !== null && !isGameDataEnabled(fsgame),
      'The game is not reading the gamedata folder', 'gamedata is disabled',
      `Mods will have no effect until this line in ${FSGAME} reads:\n\n${GAME_DATA_LINE}`,
      [{ title: 'Fix', action: dismiss => enableGameData(path.join(game, FSGAME)).then(dismiss)
        .catch(err => api.showErrorNotification('Could not edit ' + FSGAME, err)) }])

    // ReShade writes ReShade.ini next to the game's executable when it is set up
    const presets = await findPresets(mods)
    const reshade = await readFile(path.join(game, 'ReShade.ini')).then(() => true, () => false)
    warn(api, `stalker-${GAME.key}-reshade-missing`, presets.length > 0 && !reshade,
      'ReShade is required by an enabled mod', 'ReShade is not installed',
      'These mods are ReShade presets and do nothing without ReShade:\n\n' + presets.join('\n') +
      `\n\nInstall ReShade on xrEngine.exe in ${game}, include the effects the preset lists, ` +
      'then select the preset in the ReShade menu.',
      [{ title: 'Get ReShade', action: () => util.opn(RESHADE_URL).catch(() => null) }])
  }
  if (game && deployment) {
    const files = await manual.findManualFiles(game, deployment)
    const ignored = await manual.loadIgnored(GAME_ID)
    const fresh = files.filter(file => !ignored.has(file.toLowerCase()))
    warn(api, manual.NOTIFICATION, fresh.length > 0,
      `${fresh.length} file(s) in gamedata were not installed by Vortex`, 'Manually installed files',
      'Vortex does not manage these, and they can interact with your mods:\n\n' +
      fresh.slice(0, 50).join('\n') + (fresh.length > 50 ? `\n... and ${fresh.length - 50} more` : ''),
      [
        { title: 'Review', action: () => api.events.emit('show-main-page', FILES_PAGE_ID) },
        { title: 'Ignore', action: dismiss => manual.saveIgnored(GAME_ID, files).then(dismiss)
          .catch(err => api.showErrorNotification('Could not save the ignore list', err)) }
      ])
  }

  const clashes = await findClashes(mods)
  const text = 'Open the Mod conflicts page to see which settings clash and to turn merging on. ' +
    'Without merging, one mod wins each whole file.'
  warn(api, `stalker-${GAME.key}-text-clashes`, !merging && clashes.length > 0,
    `${clashes.length} config or script file(s) edited by several mods`, 'Mods editing the same files', text,
    [{ title: 'Review', action: () => api.events.emit('show-main-page', PAGE_ID) }])
}

module.exports = {
  default: main,
  findClashes,
  checkGameData,
  checkDeployment
}
