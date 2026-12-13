// What the enabled mods do to the game's files, and the merge that happens at deploy
const path = require('path')
const fsp = require('fs').promises
const { openArchive } = require('./xrdb')
const ltx = require('./ltx')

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

function originals (gameDir) {
  return openArchive(path.join(gameDir, 'resources', 'configs.db'))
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

// Files two or more mods disagree on. Only .ltx files with an original can be merged.
async function analyze (mods, archive) {
  const files = []
  for (const [file, owners] of await fileOwners(mods)) {
    if (owners.length < 2) continue
    const texts = await Promise.all(owners.map(o => read(o.full)))
    if (new Set(texts.map(t => t.replace(/\s+/g, ''))).size < 2) continue
    const names = owners.map(o => o.mod.name)
    const mergeable = file.endsWith('.ltx') && archive.has(file)
    const settings = mergeable
      ? ltx.conflicts(archive.read(file).toString('latin1'), owners.map((o, i) => ({ name: o.mod.name, text: texts[i] })))
      : []
    files.push({ file, rel: owners[0].rel, mods: names, mergeable, settings })
  }
  return files.sort((a, b) => a.file.localeCompare(b.file))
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

// What one mod adds to, removes from and edits in the game's own files
async function assess (mod, archive) {
  const files = []
  for (const rel of await walk(mod.dir)) {
    const file = slash(rel)
    if (!TEXT.test(file) || !archive.has(file)) continue
    const original = archive.read(file).toString('latin1')
    const text = await read(path.join(mod.dir, rel))
    let added, removed, edited
    let existing = []
    if (file.endsWith('.ltx')) {
      const result = ltx.diff(original, text)
      added = []
      edited = []
      for (const [key, setting] of result.changes) {
        const before = result.original.get(key)
        if (before) edited.push(`${key}: ${before.value} -> ${setting.value}`)
        else added.push(key)
      }
      removed = result.missing
    } else {
      const before = names(file, original)
      const after = names(file, text)
      // an "addition" the game already has under another place or owner is not new
      const elsewhere = new Map([...before].map(name => [short(name), name]))
      added = []
      for (const name of outermost([...after].filter(name => !before.has(name)))) {
        const same = elsewhere.get(short(name))
        if (same) existing.push(`${name} (your game has ${same})`)
        else added.push(name)
      }
      removed = outermost([...before].filter(name => !after.has(name)))
      const lines = t => new Set(t.split(/\r?\n/).map(l => l.replace(/\s+/g, '')).filter(Boolean))
      const old = lines(original)
      edited = [...lines(text)].filter(l => !old.has(l))
    }
    if (added.length || existing.length || removed.length || edited.length) files.push({ file, added, existing, removed, edited })
  }
  const total = key => files.reduce((sum, f) => sum + f[key].length, 0)
  return { files, added: total('added'), existing: total('existing'), removed: total('removed'), edited: total('edited') }
}

module.exports = { analyze, assess, fileOwners, originals, walk }
