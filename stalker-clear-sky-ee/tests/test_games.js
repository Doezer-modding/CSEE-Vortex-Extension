// Run with: node tests/test_games.js
// Loads the shared code once per game, staged the way tools/package.py lays out each ZIP.
const assert = require('assert')
const Module = require('module')
const path = require('path')
const fs = require('fs')
const os = require('os')

const load = Module._load
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stalker-'))
const vortex = { fs: {}, log () {}, util: { getVortexPath: () => tmp }, selectors: {}, actions: {} }
Module._load = (name, ...rest) => name === 'vortex-api' ? vortex : load(name, ...rest)

const base = path.join(__dirname, '..')
const ids = []

async function main () {
  for (const [folder, config] of [['stalker-clear-sky-ee', 'configs'], ['stalker-soc-ee', 'config'], ['stalker-cop-ee', 'configs']]) {
    const own = path.join(base, '..', folder)
    const stage = path.join(tmp, folder)
    fs.cpSync(path.join(base, 'lib'), path.join(stage, 'lib'), { recursive: true })
    fs.copyFileSync(path.join(base, 'index.js'), path.join(stage, 'index.js'))
    fs.copyFileSync(path.join(own, 'game.js'), path.join(stage, 'game.js'))
    fs.copyFileSync(path.join(own, 'lib', 'classic-data.json.gz'), path.join(stage, 'lib', 'classic-data.json.gz'))

    let game, installer, onStart, state
    const handlers = {}
    const dispatched = []
    const api = {
      getState: () => state,
      store: { dispatch: action => dispatched.push(action) },
      events: { on: (event, fn) => { handlers[event] = fn } },
      onAsync () {}
    }
    const add = id => ids.push(id)
    require(stage).default({
      api,
      once (fn) { onStart = fn },
      registerGame: g => { game = g },
      registerInstaller: (id, priority, test, install) => { add(id); installer = { test, install } },
      registerTableAttribute: (table, attribute) => add(attribute.id),
      registerTest: add,
      registerAction () {},
      registerMerge () {},
      registerLoadOrder () {},
      registerMainPage: (icon, title, page, options) => add(options.id)
    })
    add(game.id)
    assert.strictEqual(game.id, require(path.join(stage, 'game.js')).id)

    // a bare config folder lands in gamedata
    const file = path.join(config, 'system.ltx')
    assert.ok((await installer.test([file], game.id)).supported, folder)
    const { instructions } = await installer.install([file], tmp)
    assert.strictEqual(instructions[0].destination, path.join('gamedata', file), folder)
    assert.ok(!(await installer.test([file], 'skyrim')).supported)

    const facts = require(path.join(stage, 'lib', 'classic.js')).load()
    assert.ok(facts(`gamedata/${config}/system.ltx`), `${folder}: no original-game data for system.ltx`)

    // each game merges its own fsgame file
    const fsgame = require(path.join(stage, 'game.js')).fsgame
    const gameDir = path.join(tmp, folder + '-game')
    fs.mkdirSync(gameDir)
    fs.writeFileSync(path.join(gameDir, fsgame), '$game_data$ = true| true| $fs_root$| gamedata\\\r\n')
    const originals = require(path.join(stage, 'lib', 'conflicts.js')).withFsgame({ has: () => false }, gameDir)
    assert.ok(originals.has(fsgame.toLowerCase()) && !originals.has('fsgame_other.ltx'), folder)

    // an original-game archive added from disk gets the original game's page for updates
    const { id, classicId } = require(path.join(stage, 'game.js'))
    vortex.actions.setModAttribute = (gameId, modId, key, value) => ({ gameId, modId, key, value })
    state = {
      settings: { gameMode: { discovered: {} } },
      persistent: {
        downloads: { files: { a: { modInfo: { meta: { domainName: classicId } } }, b: { modInfo: { meta: { domainName: id } } } } },
        mods: { [id]: {
          imported: { id: 'imported', archiveId: 'a', attributes: { downloadGame: id, modId: 341 } },
          linked: { id: 'linked', archiveId: 'a', attributes: { downloadGame: classicId } },
          own: { id: 'own', archiveId: 'b', attributes: { downloadGame: id } }
        } }
      }
    }
    onStart()
    const fixed = [{ gameId: id, modId: 'imported', key: 'downloadGame', value: classicId }]
    assert.deepStrictEqual(dispatched, fixed, folder)
    handlers['did-install-mod']('another-game')
    assert.deepStrictEqual(dispatched, fixed, folder)
    handlers['did-install-mod'](id)
    assert.strictEqual(dispatched.length, 2, folder)
  }
  // Vortex loads all three together: no id may be shared
  assert.strictEqual(new Set(ids).size, ids.length, ids.join())
  console.log('ok')
}

main().finally(() => fs.rmSync(tmp, { recursive: true, force: true }))
