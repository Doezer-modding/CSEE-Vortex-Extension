const assert = require('assert')
const fs = require('fs')
const Module = require('module')
const os = require('os')
const path = require('path')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'csee-order-'))
const stub = {
  actions: {
    addModRule: (gameId, modId, rule) => ({ type: 'add', modId, rule }),
    removeModRule: (gameId, modId, rule) => ({ type: 'remove', modId, rule }),
    setDeploymentNecessary: () => ({ type: 'deploy' })
  },
  selectors: {
    activeProfile: state => state.persistent.profiles.p,
    installPathForGame: () => tmp
  },
  util: {
    getVortexPath: () => tmp,
    renderModName: mod => mod.id.toUpperCase(),
    sortMods: async (gameId, mods) => mods,
    testModReference: (mod, reference) => mod.id === reference.id
  }
}
const load = Module._load
Module._load = (request, ...rest) => request === 'vortex-api' ? stub : load(request, ...rest)
const { arrange, register, swapped } = require('../lib/loadOrder')

const after = id => ({ type: 'after', reference: { id } })
const ids = mods => mods.map(mod => mod.id)

async function main () {
  // saved order first, new mods last, and a rule set elsewhere is honoured
  assert.deepStrictEqual(ids(arrange(['b', 'gone', 'a'], [{ id: 'a' }, { id: 'b' }, { id: 'c' }])), ['b', 'a', 'c'])
  assert.deepStrictEqual(ids(arrange(['b', 'a'], [{ id: 'a' }, { id: 'b', rules: [after('a')] }])), ['a', 'b'])
  // a cycle must not hang
  arrange([], [{ id: 'a', rules: [after('b')] }, { id: 'b', rules: [after('a')] }])
  assert.deepStrictEqual(swapped(['c', 'a', 'b'], ['a', 'b', 'c']), [['c', 'a'], ['c', 'b']])
  assert.deepStrictEqual(swapped(['a', 'b'], []), [])

  for (const [id, file] of [['a', 'x.ltx'], ['b', 'other.ltx'], ['c', 'X.ltx']]) {
    fs.mkdirSync(path.join(tmp, id))
    fs.writeFileSync(path.join(tmp, id, file), '')
  }
  const mods = Object.fromEntries(['a', 'b', 'c'].map(id => [id, { id, installationPath: id }]))
  mods.c.rules = [after('a')]
  const enabled = { enabled: true }
  const state = { persistent: { profiles: { p: { id: 'p', gameId: 'g', modState: { a: enabled, b: enabled, c: enabled } } }, mods: { g: mods } } }
  const dispatched = []
  let order
  register({
    api: { getState: () => state, store: { dispatch: action => dispatched.push(action) } },
    registerLoadOrder: info => { order = info }
  }, 'g')

  const first = await order.deserializeLoadOrder()
  assert.deepStrictEqual(ids(first), ['a', 'b', 'c'])
  // saving without moving anything writes no rule
  await order.serializeLoadOrder(first, first)
  assert.deepStrictEqual(dispatched, [])
  // c moves to the top: its rule after a goes, a (same file) now follows it, b needs none
  await order.serializeLoadOrder([first[2], first[0], first[1]], first)
  assert.deepStrictEqual(dispatched, [
    { type: 'remove', modId: 'c', rule: after('a') },
    { type: 'add', modId: 'a', rule: after('c') },
    { type: 'deploy' }
  ])
  mods.c.rules = []
  mods.a.rules = [after('c')]
  assert.deepStrictEqual(ids(await order.deserializeLoadOrder()), ['c', 'a', 'b'])
  console.log('ok')
}

main().catch(err => { console.error(err); process.exitCode = 1 })
