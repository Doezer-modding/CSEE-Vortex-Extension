// Vortex extension for S.T.A.L.K.E.R. Clear Sky Enhanced Edition
const path = require('path')
const { readFile, readdir } = require('fs').promises
const { fs, log, selectors, util } = require('vortex-api')

const GAME_ID = 'stalkerclearskyenhancededition'
const STEAMAPP_ID = '2427420'
const GOGAPP_ID = '1709591792'
// Folders that sit directly in the game directory
const ROOT_DIRS = ['gamedata', 'bin']
// Folders that sit inside gamedata, for archives packed without it
const GAMEDATA_DIRS = ['anims', 'configs', 'meshes', 'scripts', 'shaders', 'sounds', 'spawns', 'textures']
// Packed archives (.db, .db0, .xdb) and the folders fsgame_cs.ltx reads them from
const DB_FILE = /\.x?db[0-9a-z]?$/i
const DB_DIRS = ['patches', 'resources', 'levels', 'localization', 'mp']
const FSGAME = 'fsgame_cs.ltx'
// Nexus page of the original (2008) Clear Sky
const CLASSIC_ID = 'stalkerclearsky'
// Under "Saved Games", with one subfolder per store
const SAVES_DIR = 'stalker clear sky - ee'
// Loose gamedata files the game ships with, and Vortex's own markers
const STOCK_FILE = /^gamedata[\\/]textures[\\/]intro[\\/][^\\/]+\.mp4$|__folder_managed_by_vortex$|\.vortex_backup$/i

function main (context) {
  context.registerGame({
    id: GAME_ID,
    name: 'S.T.A.L.K.E.R Clear Sky Enhanced Edition',
    mergeMods: true,
    queryPath: findGame,
    supportedTools: [],
    queryModPath: () => '.',
    logo: 'gameart.jpg',
    executable: () => 'xrEngine.exe',
    requiredFiles: ['fsgame_cs.ltx'],
    setup: discovery => fs.ensureDirWritableAsync(discovery.path, () => Promise.resolve()),
    environment: {
      SteamAPPId: STEAMAPP_ID
    },
    details: {
      steamAppId: STEAMAPP_ID,
      gogAppId: GOGAPP_ID,
      compatibleDownloads: [CLASSIC_ID]
    }
  })
  context.registerInstaller('stalker-clear-sky-ee-mod', 25, testSupportedContent,
    (files, destinationPath) => installContent(context.api, files, destinationPath))
  context.registerAction('mod-icons', 300, 'open-ext', {}, 'Open game logs and saves',
    () => {
      util.opn(path.join(util.getVortexPath('home'), 'Saved Games', SAVES_DIR))
        .catch(err => context.api.showErrorNotification(
          'No logs or saves yet. Start the game once.', err, { allowReport: false }))
    },
    () => selectors.activeGameId(context.api.getState()) === GAME_ID)
  context.once(() => context.api.onAsync('did-deploy', (profileId, deployment) =>
    checkDeployment(context.api, profileId, deployment)
      .catch(err => log('warn', 'Clear Sky deployment check failed', err.message))))
  return true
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
    supported: gameId === GAME_ID && !isFomod && findLayout(files) !== null,
    requiredFiles: []
  })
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

async function walk (root, dir = '') {
  const found = []
  for (const entry of await readdir(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name)
    if (entry.isDirectory()) found.push(...await walk(root, rel))
    else found.push(rel)
  }
  return found
}

// mods: [{ name, dir }]. Returns the .ltx and .script files that mods disagree on.
async function findClashes (mods) {
  const byFile = new Map()
  for (const mod of mods) {
    for (const file of await walk(mod.dir)) {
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

// Files under gamedata that no mod deployed: manual installs
async function findManualFiles (gameDir, deployment) {
  const deployed = new Set(Object.values(deployment).flat().map(f => f.relPath.toLowerCase()))
  const files = await walk(gameDir, 'gamedata').catch(err => {
    if (err.code === 'ENOENT') return []
    throw err
  })
  return files.filter(file => !STOCK_FILE.test(file) && !deployed.has(file.toLowerCase()))
}

// Shows the warning, or clears an old one when there is nothing left to say
function warn (api, id, show, message, title, text) {
  if (!show) return api.dismissNotification(id)
  api.sendNotification({
    id,
    type: 'warning',
    message,
    allowSuppress: true,
    actions: [{
      title: 'Details',
      action: () => api.showDialog('info', title, { text }, [{ label: 'Close' }])
    }]
  })
}

async function checkDeployment (api, profileId, deployment) {
  const state = api.getState()
  const profile = state.persistent.profiles[profileId]
  if (!profile || profile.gameId !== GAME_ID) return
  const staging = selectors.installPathForGame(state, GAME_ID)
  const mods = Object.values(state.persistent.mods[GAME_ID] || {})
    .filter(mod => profile.modState?.[mod.id]?.enabled && mod.installationPath)
    .map(mod => ({
      name: mod.attributes?.customFileName || mod.attributes?.name || mod.id,
      dir: path.join(staging, mod.installationPath),
      classic: mod.attributes?.downloadGame === CLASSIC_ID
    }))

  const classic = mods.filter(mod => mod.classic).map(mod => mod.name)
  warn(api, 'stalker-cs-classic-mods', classic.length > 0,
    `${classic.length} mod(s) made for the original Clear Sky`, 'Mods for the original game',
    'These come from the original game\'s Nexus page and may not work on Enhanced Edition:\n\n' +
    classic.join('\n'))

  const game = state.settings.gameMode.discovered[GAME_ID]?.path
  if (game && deployment) {
    const manual = await findManualFiles(game, deployment)
    warn(api, 'stalker-cs-manual-files', manual.length > 0,
      `${manual.length} file(s) in gamedata were not installed by Vortex`, 'Manually installed files',
      'Vortex does not manage these, and they can interact with your mods:\n\n' +
      manual.slice(0, 50).join('\n') + (manual.length > 50 ? `\n... and ${manual.length - 50} more` : ''))
  }

  const clashes = await findClashes(mods)
  const text = 'Only one version of each file below is used, so the other mods\' changes to it are lost. ' +
    'Compare them in a diff tool such as WinMerge if you need both.\n\n' +
    clashes.map(c => `${c.file}\n    ${c.mods.join(', ')}`).join('\n')
  warn(api, 'stalker-cs-text-clashes', clashes.length > 0,
    `${clashes.length} config or script file(s) edited by several mods`, 'Mods editing the same files', text)
}

module.exports = {
  default: main,
  findClashes,
  checkDeployment
}
