// Run with: node tests/test_installer.js
const assert = require('assert')
const Module = require('module')
const path = require('path')
const fs = require('fs')
const os = require('os')

const load = Module._load
let staging
const vortex = { fs: {}, log () {}, util: { getVortexPath: () => path.join(tmp, 'userData') }, selectors: { installPathForGame: () => staging, activeGameId: () => 'stalkerclearskyenhancededition' } }
Module._load = (name, ...rest) => name === 'vortex-api' ? vortex : load(name, ...rest)

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'csee-'))
function write (rel, text) {
  const file = path.join(tmp, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}

let test, install
const extension = require('..')
extension.default({
  api: { getState: () => ({ settings: { gameMode: { discovered: { stalkerclearskyenhancededition: { path: path.join(tmp, 'game') } } } } }) },
  once () {},
  registerAction () {},
  registerTableAttribute () {}, registerTest () {},
  registerMerge () {},
  registerLoadOrder () {},
  registerMainPage () {},
  registerGame () {},
  registerInstaller (id, priority, t, i) { test = t; install = i }
})

const p = s => s.split('/').join(path.sep)
const ID = 'stalkerclearskyenhancededition'

async function check (files, expected) {
  const { supported } = await test(files.map(p), ID)
  assert.strictEqual(supported, expected !== null, files.join())
  if (!supported) return
  const { instructions } = await install(files.map(p), path.join(tmp, 'archive'))
  assert.deepStrictEqual(instructions.map(i => i.destination), expected.map(p), files.join())
}

async function run () {
  // wrapper folder is stripped, extensionless files are kept
  await check(['Mod/', 'Mod/fsgame_cs.ltx', 'Mod/gamedata/', 'Mod/gamedata/configs/a.ltx', 'Mod/gamedata/LICENSE'],
    ['fsgame_cs.ltx', 'gamedata/configs/a.ltx', 'gamedata/LICENSE'])
  await check(['README.md', 'gamedata/scripts/a.script'], ['README.md', 'gamedata/scripts/a.script'])
  await check(['Mod/configs/a.ltx'], ['gamedata/configs/a.ltx'])
  await check(['bin/dxgi.dll'], ['bin/dxgi.dll'])
  // unknown layout, variants and FOMOD go to Vortex's own installers
  await check(['readme.txt'], null)
  await check(['A/gamedata/a.ltx', 'B/gamedata/a.ltx'], null)
  await check(['fomod/ModuleConfig.xml', 'gamedata/a.ltx'], null)
  // packed archives
  await check(['Mod/a.db0'], ['patches/a.db0'])
  await check(['Mod/patches/a.xdb', 'Mod/readme.txt'], ['patches/a.xdb'])
  await check(['resources/a.db'], ['resources/a.db'])
  await check(['Thumbs.db'], null)

  // fsgame_cs.ltx is skipped only when it matches the game's apart from whitespace
  write('game/fsgame_cs.ltx', 'a = true|\t  true\r\n')
  write('archive/fsgame_cs.ltx', 'a = true|true\n')
  await check(['fsgame_cs.ltx', 'gamedata/a.ltx'], ['gamedata/a.ltx'])
  write('archive/fsgame_cs.ltx', 'a = false|true\n')
  await check(['fsgame_cs.ltx', 'gamedata/a.ltx'], ['fsgame_cs.ltx', 'gamedata/a.ltx'])
  // the backup Vortex keeps is the original, not the deployed copy
  write('game/fsgame_cs.ltx.vortex_backup', 'a = true|true')
  await check(['fsgame_cs.ltx', 'gamedata/a.ltx'], ['fsgame_cs.ltx', 'gamedata/a.ltx'])

  // only files that really differ are reported
  write('one/gamedata/system.ltx', 'x = 1')
  write('two/gamedata/System.ltx', 'x = 2')
  write('one/gamedata/same.script', 'a = 1')
  write('two/gamedata/same.script', 'a=1')
  assert.deepStrictEqual(
    await extension.findClashes([{ name: 'one', dir: path.join(tmp, 'one') }, { name: 'two', dir: path.join(tmp, 'two') }]),
    [{ file: p('gamedata/system.ltx'), mods: ['one', 'two'] }])
  // a classic archive added from disk is filed under this game; its looked-up origin still counts
  const { fromClassic } = require('../lib/classic')
  const imported = domainName => fromClassic({ archiveId: 'a', attributes: { downloadGame: ID } },
    { persistent: { downloads: { files: { a: { modInfo: { meta: { domainName } } } } } } }, 'stalkerclearsky')
  assert.strictEqual(imported('stalkerclearsky'), true)
  assert.strictEqual(imported(ID), false)
  // deployment warnings
  staging = tmp
  const shown = {}
  const api = {
    getState: () => ({
      settings: { gameMode: { discovered: { [ID]: { path: path.join(tmp, 'game') } } } },
      persistent: {
        profiles: { p: { gameId: ID, modState: { old: { enabled: true } } } },
        mods: { [ID]: { old: { id: 'old', installationPath: 'one', attributes: { downloadGame: 'stalkerclearsky' } } } }
      }
    }),
    sendNotification: n => { shown[n.id] = n.message },
    dismissNotification: id => { delete shown[id] }
  }
  for (const file of ['configs/mine.ltx', 'configs/deployed.ltx', 'configs/__folder_managed_by_vortex', 'textures/intro/intro_gsc.mp4']) {
    write('game/gamedata/' + file, '')
  }
  write('one/preset.ini', 'Techniques=Curves@Curves.fx')
  // Vortex dropped the merged fsgame without restoring the game's copy: put it back
  fs.rmSync(path.join(tmp, 'game/fsgame_cs.ltx'))
  write('game/fsgame_cs.ltx.vortex_backup', '$game_data$ = true| false| $fs_root$| gamedata\\\r\nb = 1')
  await extension.checkDeployment(api, 'p', { '': [{ relPath: p('gamedata/configs/Deployed.ltx') }] })
  assert.deepStrictEqual(shown, {
    'stalker-cs-classic-mods': '1 mod(s) made for the original Clear Sky',
    'stalker-cs-manual-files': '1 file(s) in gamedata were not installed by Vortex',
    'stalker-cs-gamedata-off': 'The game is not reading the gamedata folder',
    'stalker-cs-reshade-missing': 'ReShade is required by an enabled mod'
  })

  // ignored files stay quiet until a new one appears
  const manual = require('../lib/manual')
  const gameDir = path.join(tmp, 'game')
  const found = await manual.findManualFiles(gameDir, { '': [{ relPath: p('gamedata/configs/Deployed.ltx') }] })
  await manual.saveIgnored(ID, found)
  await extension.checkDeployment(api, 'p', { '': [{ relPath: p('gamedata/configs/Deployed.ltx') }] })
  assert.ok(!('stalker-cs-manual-files' in shown))
  write('game/gamedata/configs/new.ltx', 'x')
  await extension.checkDeployment(api, 'p', { '': [{ relPath: p('gamedata/configs/Deployed.ltx') }] })
  assert.strictEqual(shown['stalker-cs-manual-files'], '1 file(s) in gamedata were not installed by Vortex')
  // the page reads what is deployed from Vortex's manifests
  write('game/vortex.deployment.json', JSON.stringify({ files: [{ relPath: p('gamedata/configs/new.ltx') }] }))
  const listed = await manual.findManualFiles(gameDir, await manual.readDeployment(gameDir))
  assert.ok(!listed.includes(p('gamedata/configs/new.ltx')) && listed.includes(p('gamedata/configs/mine.ltx')))

  // the health check's fix rewrites only that line and keeps a backup
  const result = await extension.checkGameData(api)
  await result.automaticFix()
  assert.strictEqual(fs.readFileSync(path.join(tmp, 'game/fsgame_cs.ltx'), 'latin1'),
    '$game_data$ = true | true | $fs_root$ | gamedata\\\r\nb = 1')
  assert.ok(fs.existsSync(path.join(tmp, 'game/fsgame_cs.ltx.bak')))
  assert.strictEqual(await extension.checkGameData(api), undefined)
  fs.rmSync(tmp, { recursive: true })
  console.log('ok')
}

run().catch(err => { console.error(err); process.exit(1) })
