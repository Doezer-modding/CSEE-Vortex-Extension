// Run with: node tests/test_games.js
// Loads the shared code once per game, staged the way tools/package.py lays out each ZIP.
const assert = require('assert')
const { createHash } = require('crypto')
const Module = require('module')
const path = require('path')
const fs = require('fs')
const os = require('os')

const load = Module._load
const base = path.join(__dirname, '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stalker-'))
const vortex = {
  fs: {}, log () {}, util: { getVortexPath: () => tmp },
  selectors: { activeGameId: state => state.gameId }, actions: {},
  MainPage: { Header: 'header', Body: 'body' }
}
let pageState
const react = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState: () => [pageState.shift(), () => {}],
  useEffect () {}
}
Module._load = (name, ...rest) => name === 'vortex-api' ? vortex
  : name === 'react' ? react : load(name, ...rest)
const ids = []

async function checkScriptPatch (installer, id, gameDir, config) {
  const name = 'scripts/test.script'
  const original = Buffer.from('first\r\n-- \xe9\r\n', 'latin1')
  const table = Buffer.alloc(18 + name.length)
  table.writeUInt16LE(table.length - 2)
  table.writeUInt32LE(original.length, 2)
  table.writeUInt32LE(original.length, 6)
  table.write(name, 14)
  table.writeUInt32LE(8 + table.length, table.length - 4)
  const header = Buffer.alloc(8)
  header.writeUInt32LE(1)
  header.writeUInt32LE(table.length, 4)
  fs.mkdirSync(path.join(gameDir, 'resources'))
  fs.writeFileSync(path.join(gameDir, 'resources', 'configs.db'), Buffer.concat([header, table, original]))

  const extracted = fs.mkdtempSync(path.join(tmp, 'patch-'))
  const manifest = 'xray-script-patches.json'
  const asset = path.join('payload', 'custom.xml')
  const files = [manifest, asset, 'README.txt']
  const patch = {
    file: 'test.script',
    offset: 7,
    sha256: createHash('sha256').update(original).digest('hex'),
    insert: 'hook()\r\n'
  }
  const save = changes => fs.writeFileSync(path.join(extracted, manifest),
    JSON.stringify({ format: 1, patches: [{ ...patch, ...changes }] }))
  const install = () => installer.install(files, extracted)

  assert.ok((await installer.test(files, id)).supported)
  save({ sha256: '0'.repeat(64) })
  await assert.rejects(install, /Stock test\.script does not match/)
  save({ file: '../test.script' })
  await assert.rejects(install, /Invalid script patch/)
  assert.deepStrictEqual(fs.readdirSync(extracted), [manifest])

  save({})
  const { instructions } = await install()
  assert.deepStrictEqual(instructions.map(({ type, destination }) => [type, destination]), [
    ['copy', path.join('gamedata', config, 'ui', 'custom.xml')],
    ['copy', path.join('gamedata', 'scripts', 'test.script')]
  ])
  assert.deepStrictEqual(fs.readFileSync(path.join(extracted, instructions[1].source)),
    Buffer.from('first\r\nhook()\r\n-- \xe9\r\n', 'latin1'))
  assert.ok(!fs.existsSync(path.join(gameDir, 'gamedata')))

  const localized = path.join('payload', 'text', 'zh_tw', 'custom.xml')
  const v2 = fs.mkdtempSync(path.join(tmp, 'patch-v2-'))
  const saveV2 = inserts => fs.writeFileSync(path.join(v2, manifest),
    JSON.stringify({ format: 2, patches: [{ file: patch.file, sha256: patch.sha256, inserts }] }))
  const installV2 = (...extra) => installer.install([...files, localized, ...extra], v2)
  const inserts = [{ offset: 0, insert: 'before()\r\n' }, { offset: original.length, insert: 'after()\r\n' }]
  saveV2([...inserts].reverse())
  await assert.rejects(installV2, /out-of-order patch offset/)
  saveV2([inserts[0], inserts[0]])
  await assert.rejects(installV2, /out-of-order patch offset/)
  saveV2(inserts)
  await assert.rejects(() => installV2('payload/text/../custom.xml'), /Unexpected file/)
  assert.deepStrictEqual(fs.readdirSync(v2), [manifest])
  const result = await installV2()
  assert.deepStrictEqual(result.instructions.map(x => x.destination), [
    path.join('gamedata', config, 'ui', 'custom.xml'),
    path.join('gamedata', config, 'text', 'zh_tw', 'custom.xml'),
    path.join('gamedata', 'scripts', 'test.script')
  ])
  assert.deepStrictEqual(fs.readFileSync(path.join(v2, result.instructions[2].source)),
    Buffer.from('before()\r\nfirst\r\n-- \xe9\r\nafter()\r\n', 'latin1'))
  assert.ok(!fs.existsSync(path.join(gameDir, 'gamedata')))
}

async function main () {
  for (const [folder, config] of [['stalker-clear-sky-ee', 'configs'], ['stalker-soc-ee', 'config'], ['stalker-cop-ee', 'configs']]) {
    const own = path.join(base, '..', folder)
    const stage = path.join(tmp, folder)
    fs.cpSync(path.join(base, 'lib'), path.join(stage, 'lib'), { recursive: true })
    fs.copyFileSync(path.join(base, 'index.js'), path.join(stage, 'index.js'))
    fs.copyFileSync(path.join(own, 'game.js'), path.join(stage, 'game.js'))
    fs.copyFileSync(path.join(own, 'lib', 'classic-data.json.gz'), path.join(stage, 'lib', 'classic-data.json.gz'))

    let game, installer, merge, loadOrder, onStart
    let activeGameId, state
    const handlers = {}
    const dispatched = []
    const api = {
      getState: () => state || { gameId: activeGameId },
      store: { dispatch: action => dispatched.push(action) },
      events: { on: (event, fn) => { handlers[event] = fn } },
      onAsync () {}
    }
    const pages = new Map()
    const add = id => ids.push(id)
    require(stage).default({
      api,
      once (fn) { onStart = fn },
      registerGame: g => { game = g },
      registerInstaller: (id, priority, test, install) => { add(id); installer = { test, install } },
      registerTableAttribute: (table, attribute) => add(attribute.id),
      registerTest: add,
      registerAction () {},
      registerMerge: (test, mergeFiles) => { merge = { test, mergeFiles } },
      registerLoadOrder: info => { loadOrder = info },
      registerMainPage: (icon, title, page, options) => {
        add(options.id)
        pages.set(title, { page, options })
      }
    })
    add(game.id)
    const { id, short, fsgame, classicId } = require(path.join(stage, 'game.js'))
    assert.strictEqual(game.id, id)
    assert.strictEqual(loadOrder.gameId, id)
    assert.deepStrictEqual(game.details.compatibleDownloads, [classicId])
    assert.strictEqual(typeof merge.test, 'function')
    assert.strictEqual(typeof merge.mergeFiles, 'function')
    assert.deepStrictEqual([...pages.keys()], ['Mod conflicts', 'Unmanaged files', 'Assistant'])
    for (const { options } of pages.values()) {
      activeGameId = id
      assert.ok(options.visible(), folder)
      activeGameId = 'another-game'
      assert.ok(!options.visible(), folder)
    }

    pageState = [{
      files: [{ file: 'example.ltx', mergeable: false, mods: ['Example'], items: [{}] }],
      assessments: []
    }, null, 0, false, {}]
    const conflictsPage = pages.get('Mod conflicts')
    const text = JSON.stringify(conflictsPage.page(conflictsPage.options.props()))
    assert.ok(text.includes(`because the original ${short} had them`), folder)
    assert.ok(text.includes(`what the original ${short} had`), folder)
    assert.ok(!text.includes('2008'), folder)

    // a bare config folder lands in gamedata
    const file = path.join(config, 'system.ltx')
    assert.ok((await installer.test([file], game.id)).supported, folder)
    const { instructions } = await installer.install([file], tmp)
    assert.strictEqual(instructions[0].destination, path.join('gamedata', file), folder)
    assert.ok(!(await installer.test([file], 'skyrim')).supported)

    const facts = require(path.join(stage, 'lib', 'classic.js')).load()
    assert.ok(facts(`gamedata/${config}/system.ltx`), `${folder}: no original-game data for system.ltx`)

    // each game merges its own fsgame file
    const gameDir = path.join(tmp, folder + '-game')
    fs.mkdirSync(gameDir)
    fs.writeFileSync(path.join(gameDir, fsgame), '$game_data$ = true| true| $fs_root$| gamedata\\\r\n')
    const originals = require(path.join(stage, 'lib', 'conflicts.js')).withFsgame({ has: () => false }, gameDir)
    assert.ok(originals.has(fsgame.toLowerCase()) && !originals.has('fsgame_other.ltx'), folder)

    if (folder !== 'stalker-clear-sky-ee') {
      state = { settings: { gameMode: { discovered: { [id]: { path: gameDir } } } } }
      await checkScriptPatch(installer, id, gameDir, config)
    } else {
      assert.ok(!(await installer.test(['xray-script-patches.json'], id)).supported)
    }

    // an original-game archive added from disk gets the original game's page for updates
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
