const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const Module = require('module')
const ltx = require('../lib/ltx')

const original = '[actor]\r\nweight = 60 ; kg\r\nwalk = 1\r\n[bag]\r\nsize = 50\r\n'
const heavy = original.replace('weight = 60', 'weight = 180')
const stamina = original.replace('walk = 1', 'walk = 2').replace('size = 50', 'size = 50\r\nextra = yes')
const cheat = original.replace('weight = 60', 'weight = 1000')

assert.deepStrictEqual(ltx.conflicts(original, [{ name: 'a', text: heavy }, { name: 'b', text: stamina }]), [])
assert.deepStrictEqual(ltx.conflicts(original, [{ name: 'a', text: heavy }, { name: 'c', text: cheat }]),
  [{ key: '[actor] weight', original: '60', owners: [{ mod: 'a', value: '180' }, { mod: 'c', value: '1000' }] }])
assert.strictEqual(ltx.mergeInto(ltx.mergeInto(original, original, heavy), original, stamina),
  '[actor]\r\nweight = 180 ; kg\r\nwalk = 2\r\n[bag]\r\nsize = 50\r\nextra = yes\r\n')
assert.ok(ltx.mergeInto(original, original, cheat, { '[actor] weight': '180' }).includes('weight = 180'))

// the page renders its data without Vortex, with a stand-in for React
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-conflicts-'))
let state = []
const React = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState: () => [state.shift(), () => {}],
  useEffect: () => {}
}
const mock = { actions: {}, log () {}, selectors: {}, util: { getVortexPath: () => tmp }, Icon: 'icon', Toggle: 'toggle', MainPage: { Header: 'header', Body: 'body' } }
const load = Module._load
Module._load = (name, ...rest) => name === 'react' ? React
  : name === 'vortex-api' ? mock
    : load(name, ...rest)
const Page = require('../lib/page')
const data = {
  files: [{ file: 'f.ltx', mergeable: true, mods: ['a', 'c'], settings: [{ key: '[actor] weight', original: '60', owners: [{ mod: 'a', value: '180' }, { mod: 'c', value: '1000' }] }] }],
  assessments: [{ name: 'a', classic: true, added: 0, existing: 0, removed: 1, edited: 0, files: [{ file: 'f.ltx', added: [], existing: [], removed: ['x'], edited: [] }] }]
}
state = [data, null, 0, false, { a: true }]
const text = JSON.stringify(Page({ api: {}, merger: { settings: { enabled: true, choices: {} } } }))
for (const expected of ['[actor] weight', 'Mod order: 1000 (c)', 'Original: 60', 'Merged mods', 'a  +  c', 'merged, 1 to choose', 'original Clear Sky', 'removes 1', 'Adds nothing your game', 'Deploy mods']) {
  assert.ok(text.includes(expected), expected)
}
// Vortex's .ltx warnings are hidden only when merging was on at startup
const merging = require('../lib/merge')
assert.strictEqual(merging.create({}, 'game').hidden, false)
fs.mkdirSync(path.join(tmp, 'game'))
fs.writeFileSync(path.join(tmp, 'game', 'merge-settings.json'), '{"enabled":true}')
assert.strictEqual(merging.create({}, 'game').hidden, true)

// an old merge result is cleared even when there is nothing left to merge
const vortex = require('vortex-api')
vortex.selectors.installPathForGame = () => path.join(tmp, 'staging')
vortex.selectors.activeProfile = () => ({ id: 'p' })
vortex.util.sortMods = async (game, mods) => mods
fs.mkdirSync(path.join(tmp, 'staging', '__merged'), { recursive: true })
const api = { getState: () => ({ persistent: { profiles: { p: { gameId: 'off' } }, mods: {} } }) }
const stale = merging.create(api, 'off').prepare('p').then(() =>
  assert.ok(!fs.existsSync(path.join(tmp, 'staging', '__merged'))))

// a removed menu and a removed button are both reported, by place
const game = '<w><main><btn name="load"/><btn name="store"/></main><mods><btn name="back"/></mods></w>'
fs.mkdirSync(path.join(tmp, 'gamedata'))
fs.writeFileSync(path.join(tmp, 'gamedata', 'menu.xml'), '<w><main><btn name="load"/><!-- <btn name="store"/> --><btn name="back"/></main></w>')
stale.then(() => require('../lib/conflicts').assess({ dir: tmp }, { has: () => true, read: () => Buffer.from(game) })).then(result => {
  assert.deepStrictEqual(result.files[0].removed, ['main > store', 'mods'])
  assert.strictEqual(result.added, 0)
  assert.deepStrictEqual(result.files[0].existing, ['main > back (your game has mods > back)'])
  fs.rmSync(tmp, { recursive: true, force: true })
  console.log('ok')
})
