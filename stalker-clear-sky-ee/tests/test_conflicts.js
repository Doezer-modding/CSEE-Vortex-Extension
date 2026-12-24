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

// a saved choice counts only while the setting clashes and a mod or the original offers the value
{
  const { openChoices } = require('../lib/conflicts')
  const clash = ltx.conflicts(original, [{ name: 'a', text: heavy }, { name: 'c', text: cheat }])
  assert.deepStrictEqual(openChoices(clash, { '[actor] weight': '180' }), { '[actor] weight': '180' })
  assert.deepStrictEqual(openChoices(clash, { '[actor] weight': '60' }), { '[actor] weight': '60' })
  // from a mod since removed, or for a setting no longer in dispute
  assert.deepStrictEqual(openChoices(clash, { '[actor] weight': '999', '[actor] walk': '2' }), {})
  assert.deepStrictEqual(openChoices(clash, undefined), {})
}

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
// lines a mod moved into a new #include file stay removed, for classic mods too
{
  const base = '[a]\r\nx = 1\r\n[b]\r\ny = 2\r\n'
  const split = '#include "extra.ltx"\r\n[a]\r\nx = 1\r\n'
  const { lineItems, mergeRules } = require('../lib/conflicts')
  const rules = mergeRules(lineItems(base, split, null, { classic: true }, false))
  const merged = ltx.mergeInto(base, base, split, undefined, rules.skip, rules.drop)
  assert.ok(!merged.includes('[b]') && !merged.includes('y = 2') && merged.includes('#include "extra.ltx"'), merged)
}
const Page = require('../lib/page')
const data = {
  files: [{ file: 'f.ltx', mergeable: true, mods: ['a', 'c'], settings: [{ key: '[actor] weight', original: '60', owners: [{ mod: 'a', value: '180' }, { mod: 'c', value: '1000' }] }] },
    { file: 'gamedata/scripts/s.script', mergeable: false, mods: ['a', 'c'], overlap: 'c', settings: [], items: [] }],
  assessments: [{ name: 'a', classic: true, added: 0, existing: 0, removed: 1, edited: 0, files: [{ file: 'f.ltx', added: [], existing: [], removed: ['x'], edited: [] }] }]
}
state = [data, null, 0, false, { a: true }]
const text = JSON.stringify(Page({ api: {}, merger: { settings: { enabled: true, choices: {} } } }))
for (const expected of ['[actor] weight', 'Mod order: 1000 (c)', 'Original: 60', 'Merged mods', 'a  +  c', 'merged, 1 to choose', 'original Clear Sky', 'removes 1', 'Adds nothing your game', 'Deploy mods', 'Merge .script files', 'c changes lines another mod changes: not merged']) {
  assert.ok(text.includes(expected), expected)
}
// every line is listed without opening anything, with what deployment will do lit
state = ['', 'all', 200]
const lines = JSON.stringify(Page.LinesPanel({
  files: [{ file: 'gamedata/configs/a.ltx', items: [{ key: '[s] new', kind: 'missing', mod: 'old', follow: false, update: true }] }],
  settings: { enabled: true, lines: {} }
}))
for (const expected of ['configs/a.ltx', '[s] new', 'drops the line', 'game update?', '"btn btn-xs btn-primary","disabled":false']) {
  assert.ok(lines.includes(expected) || lines.includes(JSON.stringify(expected).slice(1, -1)), expected)
}
// Vortex's .ltx and .script warnings are hidden only when their merge was on at startup
const merging = require('../lib/merge')
assert.strictEqual(merging.create({}, 'game').hidden, false)
assert.strictEqual(merging.create({}, 'game').hiddenScripts, false)
fs.mkdirSync(path.join(tmp, 'game'))
fs.writeFileSync(path.join(tmp, 'game', 'merge-settings.json'), '{"enabled":true}')
assert.strictEqual(merging.create({}, 'game').hidden, true)
assert.strictEqual(merging.create({}, 'game').hiddenScripts, false)
fs.writeFileSync(path.join(tmp, 'game', 'merge-settings.json'), '{"enabled":false,"scripts":true}')
assert.strictEqual(merging.create({}, 'game').hidden, false)
assert.strictEqual(merging.create({}, 'game').hiddenScripts, true)
fs.writeFileSync(path.join(tmp, 'game', 'merge-settings.json'), '{"enabled":true}')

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
// three-way: what the mod did versus what Enhanced Edition changed since 2008
const three = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-three-'))
fs.mkdirSync(path.join(three, 'gamedata'), { recursive: true })
fs.writeFileSync(path.join(three, 'gamedata', 'a.ltx'), '[s]\nkept = 1\nmine = 9\nboth = 7\n')
const archiveOf = text => ({ has: () => true, read: () => Buffer.from(text) })
const enhanced = '[s]\nkept = 2\nmine = 1\nboth = 2\nnew = 1\n'
const snapshot = require('../lib/classic')
const { analyze, assess, facts } = require('../lib/conflicts')
const classic = snapshot.fromFacts({
  'gamedata/a.ltx': facts('gamedata/a.ltx', enhanced, '[s]\nkept = 1\nmine = 1\nboth = 1\n')
})
const mine = '[s]\nkept = 1\nmine = 9\nboth = 7\n'
assert.strictEqual(ltx.mergeInto(enhanced, enhanced, mine, {},
  (key, setting) => snapshot.isLeftover(classic('gamedata/a.ltx'), key, setting)),
'[s]\nkept = 2\nmine = 9\nboth = 7\nnew = 1\n')
const other = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-other-'))
fs.mkdirSync(path.join(other, 'gamedata'))
fs.writeFileSync(path.join(other, 'gamedata', 'a.ltx'), enhanced.replace('mine = 1', 'mine = 5'))
analyze([{ name: 'old', dir: three, classic: true }, { name: 'new', dir: other }], archiveOf(enhanced), classic).then(files => {
  assert.deepStrictEqual(files[0].items.map(i => [i.mod, i.key, i.kind, i.follow]),
    [['old', '[s] kept', 'value', false], ['old', '[s] new', 'missing', false]])
  assert.ok(files[0].merge)
  assert.deepStrictEqual(files[0].settings.map(s => s.key), ['[s] mine'])
  return assess({ dir: three }, archiveOf(enhanced), classic)
}).then(result => {
  fs.rmSync(other, { recursive: true, force: true })
  assert.deepStrictEqual(result.files[0].undone, ['[s] kept: 2 -> 1', '[s] new (new in Enhanced Edition, dropped)'])
  assert.deepStrictEqual(result.files[0].edited, ['[s] mine: 1 -> 9', '[s] both: 2 -> 7 (Enhanced Edition changed this too)'])
  assert.deepStrictEqual(result.files[0].removed, [])
  fs.rmSync(three, { recursive: true, force: true })
})

// origin and file date decide the default; a choice overrides it
const { lineItems, mergeRules } = require('../lib/conflicts')
const without = '[s]\nkept = 1\nmine = 9\nboth = 7\n'
const decide = (mod, outdated, overrides) => lineItems(enhanced, without, classic('gamedata/a.ltx'), mod, outdated, overrides)
  .map(i => i.follow)
assert.deepStrictEqual(decide({ classic: false }, false), [true, true])
assert.deepStrictEqual(decide({ classic: true }, false), [false, false])
assert.deepStrictEqual(decide({ classic: false }, true), [true, false])
assert.deepStrictEqual(decide({ classic: true }, false, { '[s] new': 'mod' }), [false, true])
const rules = mergeRules(lineItems(enhanced, without, classic('gamedata/a.ltx'), { classic: false }, false))
assert.strictEqual(ltx.mergeInto(enhanced, enhanced, without, {}, rules.skip, rules.drop),
  '[s]\nkept = 1\nmine = 9\nboth = 7\n')

// fsgame sits next to the executable: Vortex's backup of the game's copy is its original
const fsgameDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-fsgame-'))
const stockFsgame = '$game_data$ = true| true| $fs_root$| gamedata\\\r\n$logs$ = true| false| $app_data_root$| logs\\\r\n'
const fsgameMods = { a: stockFsgame.replace('logs\\', 'mylogs\\'), b: stockFsgame + '$extra$ = false| false| $fs_root$\r\n' }
fs.mkdirSync(path.join(fsgameDir, 'game'))
fs.writeFileSync(path.join(fsgameDir, 'game', 'fsgame_cs.ltx'), 'deployed by a mod')
fs.writeFileSync(path.join(fsgameDir, 'game', 'fsgame_cs.ltx.vortex_backup'), stockFsgame)
for (const [name, text] of Object.entries(fsgameMods)) {
  fs.mkdirSync(path.join(fsgameDir, name))
  fs.writeFileSync(path.join(fsgameDir, name, 'fsgame_cs.ltx'), text)
}
const withGame = require('../lib/conflicts').withFsgame({ has: () => false }, path.join(fsgameDir, 'game'))
analyze(Object.keys(fsgameMods).map(name => ({ name, dir: path.join(fsgameDir, name) })), withGame).then(files => {
  assert.deepStrictEqual(files.map(f => [f.file, f.mergeable, f.merge]), [['fsgame_cs.ltx', true, true]])
  const base = withGame.read('fsgame_cs.ltx').toString('latin1')
  assert.strictEqual(base, stockFsgame)
  const merged = Object.values(fsgameMods).reduce((text, mod) => ltx.mergeInto(text, base, mod), base)
  assert.ok(merged.includes('mylogs\\') && merged.includes('$extra$ = false| false| $fs_root$'), merged)
  fs.rmSync(fsgameDir, { recursive: true, force: true })
})

// .script files: line-based three-way merge against the game's copy, only when turned on
{
  const script = require('../lib/script')
  const vanilla = 'local last_mode = 0\r\n\r\nfunction actor_menu_mode(mode)\r\n\tif(mode==0) then\r\n\t\tclosed()\r\n\tend\r\nend\r\n\r\nfunction other()\r\n\treturn 1\r\nend\r\n'
  const hook = name => `\tif mode < 10 then ${name}.menu_mode(mode) end\r\n`
  const after = added => vanilla.replace('function actor_menu_mode(mode)\r\n', m => m + added)
  const kit = after(hook('unload_all'))
  const probe = after(hook('artifact_belt_probe'))
  const count = (text, s) => text.split(s).length - 1

  // independent hooks at the same place both apply, once each, in deployment order, with CRLF kept
  const both = script.mergeAll(vanilla, [kit, probe]).text
  assert.strictEqual(count(both, 'unload_all.menu_mode'), 1)
  assert.strictEqual(count(both, 'artifact_belt_probe.menu_mode'), 1)
  assert.ok(both.indexOf('unload_all') < both.indexOf('artifact_belt_probe'))
  assert.ok(!/[^\r]\n/.test(both), 'line endings kept')
  // the same, one call per mod as Vortex deploys
  assert.strictEqual(script.mergeInto(script.mergeInto(vanilla, vanilla, kit), vanilla, probe), both)
  // a mod that also ships the other's hook does not add it twice
  const bundled = after(hook('artifact_belt_probe') + hook('unload_all'))
  const once = script.mergeAll(vanilla, [kit, bundled]).text
  assert.strictEqual(count(once, 'unload_all.menu_mode'), 1)
  assert.strictEqual(count(once, 'artifact_belt_probe.menu_mode'), 1)
  // changes in different parts of the file
  const far = vanilla.replace('return 1', 'return 2')
  const apart = script.mergeAll(vanilla, [kit, far]).text
  assert.ok(apart.includes('unload_all') && apart.includes('return 2'))
  // identical edits apply once
  assert.strictEqual(script.mergeAll(vanilla, [far, far, kit]).text, script.mergeAll(vanilla, [far, kit]).text)
  // two mods changing the same line are not guessed
  const edit1 = vanilla.replace('closed()', 'closed(1)')
  const edit2 = vanilla.replace('closed()', 'closed(2)')
  assert.deepStrictEqual(script.mergeAll(vanilla, [kit, edit1, edit2]), { conflict: 2 })
  assert.strictEqual(script.mergeInto(edit1, vanilla, edit2), null)

  const key = 'gamedata/scripts/actor_menu.script'
  const roots = ['kit', 'probe', 'a', 'b'].map(name => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `cs-script-${name}-`))
    fs.mkdirSync(path.join(dir, 'gamedata', 'scripts'), { recursive: true })
    const text = { kit, probe, a: edit1, b: edit2 }[name]
    fs.writeFileSync(path.join(dir, 'gamedata', 'scripts', 'actor_menu.script'), text, 'latin1')
    return { name, dir }
  })
  const [kitMod, probeMod, aMod, bMod] = roots
  const game = { has: file => file === key, read: () => Buffer.from(vanilla, 'latin1') }
  const shape = files => files.map(f => [f.file, f.mergeable, f.merge, f.overlap])
  Promise.all([
    analyze([kitMod, probeMod], game, null, { scripts: true }),
    analyze([kitMod, aMod, bMod], game, null, { scripts: true }),
    // without the game's copy there is nothing to merge against
    analyze([kitMod, probeMod], { has: () => false }, null, { scripts: true }),
    // turned off: reported as before, never merged
    analyze([kitMod, probeMod], game, null)
  ]).then(([merged, overlap, missing, off]) => {
    assert.deepStrictEqual(shape(merged), [[key, true, true, undefined]])
    assert.deepStrictEqual(shape(overlap), [[key, false, false, 'b']])
    assert.deepStrictEqual(overlap[0].mods, ['kit', 'a', 'b'])
    assert.deepStrictEqual(shape(missing), [[key, false, false, undefined]])
    assert.deepStrictEqual(shape(off), [[key, false, false, undefined]])
    roots.forEach(r => fs.rmSync(r.dir, { recursive: true, force: true }))
  })
}

stale.then(() => require('../lib/conflicts').assess({ dir: tmp }, { has: () => true, read: () => Buffer.from(game) })).then(result => {
  assert.deepStrictEqual(result.files[0].removed, ['main > store', 'mods'])
  assert.strictEqual(result.added, 0)
  assert.deepStrictEqual(result.files[0].existing, ['main > back (your game has mods > back)'])
  fs.rmSync(tmp, { recursive: true, force: true })
  console.log('ok')
})
