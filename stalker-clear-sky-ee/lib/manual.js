// Files in gamedata that Vortex did not install: finding, ignoring, and their page
const path = require('path')
const { mkdir, readFile, readdir, writeFile } = require('fs').promises
const { log, util, Icon, MainPage } = require('vortex-api')

const NOTIFICATION = `stalker-${require('../game').key}-manual-files`
// Loose gamedata files the game ships with, and Vortex's own markers
const STOCK_FILE = /^gamedata[\\/]textures[\\/](intro|outro)[\\/][^\\/]+\.mp4$|__folder_managed_by_vortex$|\.vortex_backup$/i
// shortcut: the page lists the first 500, add paging if anyone has more
const LIMIT = 500

async function walk (root, dir = '') {
  const found = []
  for (const entry of await readdir(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name)
    if (entry.isDirectory()) found.push(...await walk(root, rel))
    else found.push(rel)
  }
  return found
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

// What Vortex says it has deployed, one manifest per mod type
async function readDeployment (gameDir) {
  const manifests = (await readdir(gameDir)).filter(name => /^vortex\.deployment(\..+)?\.json$/i.test(name))
  return Promise.all(manifests.map(async name =>
    JSON.parse(await readFile(path.join(gameDir, name), 'utf8')).files))
}

const ignoreFile = gameId => path.join(util.getVortexPath('userData'), gameId, 'ignored-files.json')

// Lower-case paths the user does not want to be told about again
async function loadIgnored (gameId) {
  try {
    return new Set(JSON.parse(await readFile(ignoreFile(gameId), 'utf8')))
  } catch (err) {
    if (err.code !== 'ENOENT') log('warn', 'STALKER ignored file list unreadable', err.message)
    return new Set()
  }
}

async function saveIgnored (gameId, files) {
  await mkdir(path.dirname(ignoreFile(gameId)), { recursive: true })
  await writeFile(ignoreFile(gameId), JSON.stringify([...files].map(f => f.toLowerCase()), null, 2))
}

function Page ({ api, gameId }) {
  const React = require('react')
  const h = React.createElement
  const [data, setData] = React.useState(null)
  const [error, setError] = React.useState(null)
  const game = () => api.getState().settings.gameMode.discovered[gameId].path

  const fail = err => {
    log('warn', 'STALKER unmanaged files page failed', err.stack)
    setError(err.message)
  }
  const refresh = () => {
    setError(null)
    Promise.resolve()
      .then(async () => setData({
        files: await findManualFiles(game(), await readDeployment(game())),
        ignored: await loadIgnored(gameId)
      }))
      .catch(fail)
  }
  React.useEffect(() => {
    refresh()
    api.events.on('did-deploy', refresh)
    return () => api.events.removeListener('did-deploy', refresh)
  }, [])

  const ignore = files => {
    const ignored = new Set(files.map(f => f.toLowerCase()))
    saveIgnored(gameId, ignored).then(() => {
      if (data.files.every(f => ignored.has(f.toLowerCase()))) api.dismissNotification(NOTIFICATION)
      setData({ ...data, ignored })
    }).catch(fail)
  }

  const button = (text, icon, onClick, style = 'default') =>
    h('button', { className: `btn btn-${style}`, onClick, style: { marginRight: 8 } },
      icon ? h(Icon, { name: icon }) : null, ' ', text)

  const body = () => {
    if (error) return h('div', { className: 'alert alert-danger' }, error)
    if (!data) return h('p', null, 'Reading the gamedata folder...')
    if (!data.files.length) return h('p', null, 'Every file in gamedata was installed by Vortex.')
    const isIgnored = file => data.ignored.has(file.toLowerCase())
    const others = file => data.files.filter(f => isIgnored(f) && f !== file)
    return h('div', null,
      h('p', null, `${data.files.length} file(s), ${data.files.filter(f => !isIgnored(f)).length} not ignored. ` +
        'Vortex does not manage these, and they can interact with your mods. ' +
        'Ignored files stop the notification until new ones appear.'),
      data.files.length > LIMIT ? h('p', null, `Showing the first ${LIMIT}.`) : null,
      h('table', { className: 'table', style: { marginBottom: 0 } },
        h('tbody', null, data.files.slice(0, LIMIT).map(file => h('tr', { key: file },
          h('td', { style: { verticalAlign: 'middle', opacity: isIgnored(file) ? 0.5 : 1 } }, file),
          h('td', { style: { textAlign: 'right' } }, isIgnored(file)
            ? button('Stop ignoring', null, () => ignore(others(file)))
            : button('Ignore', null, () => ignore([...others(file), file]))))))))
  }

  return h(MainPage, null,
    h(MainPage.Header, null,
      button('Ignore all', 'hide', () => data && ignore(data.files), 'primary'),
      button('Open folder', 'open-ext', () => util.opn(path.join(game(), 'gamedata')).catch(fail)),
      button('Refresh', 'refresh', refresh)),
    h(MainPage.Body, null, h('div', { style: { height: '100%', overflow: 'auto', paddingRight: 8 } }, body())))
}

module.exports = { NOTIFICATION, Page, walk, findManualFiles, readDeployment, loadIgnored, saveIgnored }
