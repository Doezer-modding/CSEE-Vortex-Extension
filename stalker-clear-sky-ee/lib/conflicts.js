// What the enabled mods do to the game's files, and the merge that happens at deploy
const path = require('path')
const fs = require('fs')
const fsp = fs.promises
const { openArchive } = require('./xrdb')
const GAME = require('../game')
const ltx = require('./ltx')
const script = require('./script')
const { hash, isLeftover, settingId } = require('./classic')

const TEXT = /\.(ltx|script|xml)$/i
const slash = file => file.split(path.sep).join('/').toLowerCase()
const read = file => fsp.readFile(file, 'latin1')

async function walk (root, dir = '') {
  const found = []
  for (const entry of await fsp.readdir(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name)
    if (entry.isDirectory()) found.push(...await walk(root, rel))
    else found.push(rel)
  }
  return found
}

// Adds the game's fsgame file, which sits next to the executable rather than in configs.db.
// Once a mod has replaced it, Vortex keeps the game's copy as .vortex_backup.
function withFsgame (archive, gameDir) {
  const name = GAME.fsgame.toLowerCase()
  const file = path.join(gameDir, GAME.fsgame)
  const own = [file + '.vortex_backup', file].find(f => fs.existsSync(f))
  return {
    ...archive,
    has: key => (key === name && !!own) || archive.has(key),
    read: key => key === name ? fs.readFileSync(own) : archive.read(key)
  }
}

function originals (gameDir) {
  return withFsgame(openArchive(path.join(gameDir, 'resources', 'configs.db')), gameDir)
}

// slash path -> [{ mod, full, rel }], in the order of `mods` (load order)
async function fileOwners (mods) {
  const owners = new Map()
  for (const mod of mods) {
    for (const rel of await walk(mod.dir)) {
      if (!TEXT.test(rel)) continue
      const key = slash(rel)
      if (!owners.has(key)) owners.set(key, [])
      owners.get(key).push({ mod, rel, full: path.join(mod.dir, rel) })
    }
  }
  return owners
}

// True when the mod's version of an item wins. By default an Enhanced Edition mod is
// taken at its word, and an original Clear Sky mod is not: its old values and missing
// lines come from the 2008 game. A line Enhanced Edition added, missing from a mod
// older than the game's data, probably arrived with an update and is kept.
function follows (item, mod, override) {
  if (override) return override === 'mod'
  return !mod.classic && !item.update
}

const includes = text => (text.match(/^[ \t]*#include[^\r\n;]*/gm) || []).map(s => s.replace(/\s+/g, '').toLowerCase())

// The choices a mod's .ltx file leaves open: values it only has because the original
// game had them, and lines it lacks. `outdated`: the file is older than the game's data.
function lineItems (original, text, facts, mod, outdated, overrides = {}) {
  const inGame = ltx.parse(original)
  const { changes, missing } = ltx.diff(original, text)
  const items = []
  for (const [key, setting] of changes) {
    if (isLeftover(facts, key, setting)) items.push({ key, kind: 'value', value: setting.value })
  }
  // a mod that adds an #include has moved lines there: putting the game's back would define
  // the same sections twice, which the game does not load
  const known = includes(original)
  const moved = includes(text).some(line => !known.includes(line))
  for (const key of missing) {
    if (moved && !overrides[key]) {
      items.push({ key, kind: 'missing', update: false, moved })
      continue
    }
    const update = !mod.classic && outdated && !!facts?.added.has(hash(key))
    items.push({ key, kind: 'missing', update })
  }
  return items.map(item => ({
    ...item,
    game: inGame.get(item.key)?.value,
    mod: mod.name,
    classic: mod.classic,
    follow: item.moved || follows(item, mod, overrides[item.key])
  }))
}

// How ltx.mergeInto treats one mod: the values to skip and the lines to remove
function mergeRules (items) {
  const skipped = new Set(items.filter(i => i.kind === 'value' && !i.follow).map(i => i.key))
  return {
    skip: key => skipped.has(key),
    drop: new Set(items.filter(i => i.kind === 'missing' && i.follow).map(i => i.key))
  }
}

const olderThan = async (file, time) => !!time && (await fsp.stat(file)).mtimeMs < time

// Files the mods disagree on, or whose lines can be kept or dropped. Only .ltx files
// with an original can be merged, and .script files with one when `scripts` is on and
// no two mods change the same lines; `merge` marks the ones that have to be.
async function analyze (mods, archive, classic, { gameTime, lines = {}, scripts = false } = {}) {
  const files = []
  for (const [file, owners] of await fileOwners(mods)) {
    const texts = await Promise.all(owners.map(o => read(o.full)))
    const shared = new Set(texts.map(t => t.replace(/\s+/g, ''))).size > 1
    if (scripts && shared && file.endsWith('.script') && archive.has(file)) {
      const { conflict } = script.mergeAll(archive.read(file).toString('latin1'), texts)
      const entry = { file, rel: owners[0].rel, mods: owners.map(o => o.mod.name), shared, settings: [], items: [] }
      files.push(conflict === undefined
        ? { ...entry, mergeable: true, merge: true }
        : { ...entry, mergeable: false, merge: false, overlap: owners[conflict].mod.name })
      continue
    }
    const mergeable = file.endsWith('.ltx') && archive.has(file)
    let settings = []
    const items = []
    if (mergeable) {
      const original = archive.read(file).toString('latin1')
      const facts = classic?.(file)
      const rules = new Map()
      for (const [i, o] of owners.entries()) {
        const own = lineItems(original, texts[i], facts, o.mod, await olderThan(o.full, gameTime), lines[file])
        items.push(...own)
        rules.set(o.mod.name, mergeRules(own))
      }
      settings = ltx.conflicts(original, owners.map((o, i) => ({ name: o.mod.name, text: texts[i] })),
        (key, setting, mod) => rules.get(mod.name).skip(key))
    }
    if (!shared && !items.length) continue
    // a file left alone is replaced whole, which already does what every mod asks
    const merge = mergeable && (shared || items.some(i => !i.follow))
    files.push({ file, rel: owners[0].rel, mods: owners.map(o => o.mod.name), shared, mergeable, merge, settings, items })
  }
  return files.sort((a, b) => a.file.localeCompare(b.file))
}

// Saved choices still on offer: the setting still clashes and the value is the original or one
// a mod has now. A choice left by a removed or updated mod would otherwise override the others.
function openChoices (settings, choices = {}) {
  const open = {}
  for (const { key, original, owners } of settings) {
    const value = choices[key]
    if (value === undefined) continue
    if ([original, ...owners.map(o => o.value)].some(v => v !== undefined && ltx.same(v, value))) open[key] = value
  }
  return open
}

const textLines = t => new Set(t.split(/\r?\n/).map(l => l.replace(/\s+/g, '')).filter(Boolean))

// What the original game had in this file that Enhanced Edition's copy does not, and the reverse
function facts (file, now, old) {
  const only = (a, b) => [...a].filter(item => !b.has(item))
  if (file.endsWith('.ltx')) {
    const current = ltx.parse(now)
    const first = ltx.parse(old)
    const ids = map => new Set([...map].map(([key, setting]) => settingId(key, setting)))
    const keys = [...current.keys()]
    return {
      was: only(ids(first), ids(current)).map(hash),
      added: keys.filter(key => !first.has(key)).map(hash),
      changed: keys.filter(key => !first.has(key) || settingId(key, first.get(key)) !== settingId(key, current.get(key))).map(hash)
    }
  }
  const [current, first] = [names(file, now), names(file, old)]
  return {
    was: [...only(first, current).map(n => 'n:' + n), ...only(textLines(old), textLines(now)).map(l => 'l:' + l)].map(hash),
    added: only(current, first).map(n => hash('n:' + n)),
    changed: []
  }
}

// Named things a script or xml file defines: functions, text ids, or elements by their place
function names (file, text) {
  if (file.endsWith('.script')) {
    return new Set([...text.matchAll(/^[ \t]*(?:local[ \t]+)?(?:function|class)[ \t]+["']?([\w.:]+)/gm)].map(m => m[1]))
  }
  const clean = text.replace(/<!--[\s\S]*?-->/g, '')
  const ids = [...clean.matchAll(/<string\s+id="([^"]+)"/g)]
  if (ids.length) return new Set(ids.map(m => m[1]))
  const found = new Set()
  const stack = []
  for (const [, closing, tag, attributes] of clean.matchAll(/<(\/?)([A-Za-z_][\w.:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g)) {
    if (closing) {
      const open = stack.map(e => e.tag).lastIndexOf(tag)
      if (open !== -1) stack.length = open
      continue
    }
    const label = attributes.match(/\bname\s*=\s*["']([^"']*)["']/)?.[1] || tag
    // the document's outer element says nothing about where something is
    const place = [...stack.slice(1).map(e => e.label), label].join(' > ')
    if (stack.length) found.add(place)
    if (!attributes.trim().endsWith('/')) stack.push({ tag, label })
  }
  return found
}

// A removed menu is listed once, not again for each thing inside it
const outermost = list => list.filter(name =>
  !list.some(other => other !== name && name.startsWith(other + ' > ')))

// 'main > store' -> 'store', 'menu:Load' -> 'Load'
const short = name => name.split(/ > |[.:]/).pop()

// What one mod adds to, removes from and edits in the game's own files.
// With the original game's fingerprints too, differences the mod did not make itself go to
// `undone`: its copy still holds what the 2008 game had, before Enhanced Edition changed it.
async function assess (mod, archive, classic) {
  const files = []
  for (const rel of await walk(mod.dir)) {
    const file = slash(rel)
    if (!TEXT.test(file) || !archive.has(file)) continue
    const original = archive.read(file).toString('latin1')
    const text = await read(path.join(mod.dir, rel))
    const known = classic?.(file)
    const has = (set, item) => !!known && known[set].has(hash(item))
    let added, removed, edited
    let existing = []
    const undone = []
    if (file.endsWith('.ltx')) {
      const result = ltx.diff(original, text)
      added = []
      edited = []
      removed = []
      for (const [key, setting] of result.changes) {
        const before = result.original.get(key)
        const change = before ? `${key}: ${before.value} -> ${setting.value}` : key
        if (isLeftover(known, key, setting)) undone.push(before ? change : `${key} (brought back)`)
        else if (!before) added.push(key)
        else if (has('changed', key)) edited.push(`${change} (Enhanced Edition changed this too)`)
        else edited.push(change)
      }
      for (const key of result.missing) {
        if (has('added', key)) undone.push(`${key} (new in Enhanced Edition, dropped)`)
        else removed.push(key)
      }
    } else {
      const before = names(file, original)
      const after = names(file, text)
      // an "addition" the game already has under another place or owner is not new
      const elsewhere = new Map([...before].map(name => [short(name), name]))
      added = []
      for (const name of outermost([...after].filter(name => !before.has(name)))) {
        if (has('was', 'n:' + name)) {
          undone.push(`${name} (brought back)`)
          continue
        }
        const same = elsewhere.get(short(name))
        if (same) existing.push(`${name} (your game has ${same})`)
        else added.push(name)
      }
      removed = []
      for (const name of outermost([...before].filter(name => !after.has(name)))) {
        if (has('added', 'n:' + name)) undone.push(`${name} (new in Enhanced Edition, dropped)`)
        else removed.push(name)
      }
      const current = textLines(original)
      edited = []
      for (const line of textLines(text)) {
        if (current.has(line)) continue
        if (has('was', 'l:' + line)) undone.push(line)
        else edited.push(line)
      }
    }
    if (added.length || existing.length || removed.length || edited.length || undone.length) {
      files.push({ file, added, existing, removed, edited, undone })
    }
  }
  const total = key => files.reduce((sum, f) => sum + f[key].length, 0)
  return { files, added: total('added'), existing: total('existing'), removed: total('removed'), edited: total('edited'), undone: total('undone') }
}

module.exports = { analyze, assess, facts, fileOwners, follows, lineItems, mergeRules, olderThan, originals, walk, openChoices, withFsgame }
