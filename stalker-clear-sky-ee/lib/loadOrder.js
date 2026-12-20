// The Load Order tab. Vortex decides which mod wins a file from mod rules, so moving a mod
// here rewrites the rules between the mods whose files overlap. Mods lower in the list win.
const fsp = require('fs').promises
const path = require('path')
const { actions, selectors, util } = require('vortex-api')
const { walk } = require('./conflicts')

const ORDERED = ['before', 'after']

// The saved order, limited to the enabled mods, new ones last, and adjusted so that it never
// contradicts a rule set elsewhere (the Mods page or Vortex's conflict dialog)
function arrange (saved, sorted) {
  const byId = new Map(sorted.map(mod => [mod.id, mod]))
  const order = saved.filter(id => byId.has(id)).map(id => byId.get(id))
  order.push(...sorted.filter(mod => !saved.includes(mod.id)))
  const follows = (mod, other) => (mod.rules || []).some(r => r.type === 'after' && util.testModReference(other, r.reference)) ||
    (other.rules || []).some(r => r.type === 'before' && util.testModReference(mod, r.reference))
  // bounded, so rules that form a cycle cannot loop for ever
  for (let pass = 0; pass < order.length; pass++) {
    let moved = false
    for (let i = 0; i < order.length; i++) {
      for (let j = order.length - 1; j > i; j--) {
        if (follows(order[i], order[j])) {
          order.splice(j, 0, ...order.splice(i, 1))
          moved = true
          break
        }
      }
    }
    if (!moved) break
  }
  return order
}

// Pairs that swapped places, as [now earlier, now later]
function swapped (ids, prevIds) {
  const was = new Map(prevIds.map((id, i) => [id, i]))
  const pairs = []
  ids.forEach((first, i) => ids.slice(i + 1).forEach(second => {
    if (was.has(first) && was.has(second) && was.get(first) > was.get(second)) pairs.push([first, second])
  }))
  return pairs
}

function register (context, gameId) {
  const { api } = context
  const state = () => api.getState()
  const orderFile = profileId => path.join(util.getVortexPath('userData'), gameId, `loadorder-${profileId}.json`)

  const activeProfile = () => {
    const profile = selectors.activeProfile(state())
    return profile && profile.gameId === gameId ? profile : undefined
  }

  const enabledMods = async profile => {
    const mods = Object.values(state().persistent.mods[gameId] || {})
      .filter(mod => profile.modState?.[mod.id]?.enabled && mod.installationPath)
    return util.sortMods(gameId, mods, api)
  }

  async function files (mod) {
    const dir = path.join(selectors.installPathForGame(state(), gameId), mod.installationPath)
    return new Set((await walk(dir)).map(file => file.toLowerCase()))
  }

  // what the tab last showed, per profile: only a difference from this is a move by the user
  const shown = new Map()

  async function deserialize () {
    const profile = activeProfile()
    if (!profile) return []
    let saved = []
    try {
      saved = JSON.parse(await fsp.readFile(orderFile(profile.id), 'utf8'))
    } catch (err) {
      if (err.code !== 'ENOENT') api.showErrorNotification('Load order file is unreadable', err, { allowReport: false })
    }
    const mods = arrange(saved, await enabledMods(profile))
    shown.set(profile.id, mods.map(mod => mod.id))
    return mods.map(mod => ({ id: mod.id, modId: mod.id, name: util.renderModName(mod) || mod.id, enabled: true }))
  }

  async function serialize (loadOrder) {
    const profile = activeProfile()
    if (!profile) return
    const ids = loadOrder.map(entry => entry.id)
    const file = orderFile(profile.id)
    await fsp.mkdir(path.dirname(file), { recursive: true })
    await fsp.writeFile(file, JSON.stringify(ids, null, 2))

    // only mods the user moved past each other: untouched conflicts stay Vortex's to ask about
    const pairs = swapped(ids, shown.get(profile.id) || [])
    shown.set(profile.id, ids)
    const mods = state().persistent.mods[gameId] || {}
    const cache = new Map()
    const filesOf = async id => cache.get(id) || cache.set(id, await files(mods[id])).get(id)
    let changed = false

    for (const [firstId, secondId] of pairs) {
      const first = mods[firstId]
      const second = mods[secondId]
      if (!first || !second) continue
      for (const [mod, other] of [[first, second], [second, first]]) {
        for (const rule of (mod.rules || []).filter(r => ORDERED.includes(r.type) && util.testModReference(other, r.reference))) {
          api.store.dispatch(actions.removeModRule(gameId, mod.id, rule))
          changed = true
        }
      }
      const theirs = await filesOf(firstId)
      if ([...await filesOf(secondId)].some(name => theirs.has(name))) {
        api.store.dispatch(actions.addModRule(gameId, secondId, { type: 'after', reference: { id: firstId } }))
        changed = true
      }
    }
    if (changed) api.store.dispatch(actions.setDeploymentNecessary(gameId, true))
  }

  context.registerLoadOrder({
    gameId,
    deserializeLoadOrder: deserialize,
    serializeLoadOrder: serialize,
    validate: async () => undefined,
    toggleableEntries: false,
    conflictWinner: 'last',
    usageInstructions: 'Drag mods to set which one wins: when two mods have the same file, the one lower in the list ' +
      'is used. With .ltx merging on, their changes are combined and the lower mod wins where they clash. ' +
      'Moving a mod replaces the load order rules between it and the mods it passes. Deploy afterwards. ' +
      'Enable and disable mods on the Mods page.'
  })
}

module.exports = { arrange, register, swapped }
