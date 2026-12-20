// X-Ray .ltx settings: compare a mod's file with the original and merge the changes.
// Text is handled as latin1 so the game's cp1251 bytes survive untouched.
const HEADER = /^\s*\[([^\]]+)\]/

// Everything after ';' is a comment
const code = line => line.split(';')[0].trim()

// key -> { section, header, name, value, line }
function parse (text) {
  const settings = new Map()
  let section = ''
  let header = ''
  text.split(/\r?\n/).forEach((raw, line) => {
    const content = code(raw)
    if (!content) return
    const head = content.match(HEADER)
    if (head) {
      section = head[1].trim().toLowerCase()
      header = content
      return
    }
    const eq = content.indexOf('=')
    const name = (eq === -1 ? content : content.slice(0, eq)).trim()
    settings.set(`[${section}] ${name.toLowerCase()}`, {
      section, header, name, line, value: eq === -1 ? null : content.slice(eq + 1).trim()
    })
  })
  return settings
}

const same = (a, b) => (a === null || b === null) ? a === b : a.replace(/\s+/g, '') === b.replace(/\s+/g, '')

// Settings the mod changes or adds, and original settings its file no longer has
function diff (originalText, modText) {
  const original = parse(originalText)
  const mod = parse(modText)
  const changes = new Map()
  for (const [key, setting] of mod) {
    const before = original.get(key)
    if (!before || !same(before.value, setting.value)) changes.set(key, setting)
  }
  const missing = [...original.keys()].filter(key => !mod.has(key))
  return { original, changes, missing }
}

// Writes each setting into the text, keeping comments and layout
function apply (text, settings) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(/\r?\n/)
  for (const [key, setting] of settings) {
    const current = parse(lines.join('\n'))
    const target = current.get(key)
    if (target) {
      if (setting.value === null) continue
      const raw = lines[target.line]
      const comment = raw.indexOf(';') === -1 ? '' : ' ' + raw.slice(raw.indexOf(';'))
      lines[target.line] = `${target.name} = ${setting.value}${comment}`
      continue
    }
    const added = setting.value === null ? setting.name : `${setting.name} = ${setting.value}`
    const inSection = [...current.values()].filter(s => s.section === setting.section)
    const head = lines.findIndex(l => code(l).match(HEADER)?.[1].trim().toLowerCase() === setting.section)
    if (inSection.length) lines.splice(Math.max(...inSection.map(s => s.line)) + 1, 0, added)
    else if (head !== -1) lines.splice(head + 1, 0, added)
    else if (!setting.section) lines.unshift(added)
    else lines.push(setting.header, added)
  }
  return lines.join(eol)
}

// mods: [{ name, text }] in load order, the last one winning.
// Returns the settings that mods set to different values.
// `skip(key, setting)` drops changes that will not be merged.
function conflicts (originalText, mods, skip = () => false) {
  const byKey = new Map()
  for (const mod of mods) {
    for (const [key, setting] of diff(originalText, mod.text).changes) {
      if (skip(key, setting, mod)) continue
      if (!byKey.has(key)) byKey.set(key, [])
      byKey.get(key).push({ mod: mod.name, value: setting.value })
    }
  }
  const original = parse(originalText)
  return [...byKey]
    .filter(([, owners]) => owners.some(o => !same(o.value, owners[0].value)))
    .map(([key, owners]) => ({ key, original: original.get(key)?.value, owners }))
}

// Takes the lines holding these settings out of the text. A section that loses them, is left
// empty and is not in `kept` loses its header too: the mod may define it in another file.
function remove (text, keys, kept) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  let section = ''
  const emptied = new Set()
  const filled = new Set()
  const lines = text.split(/\r?\n/).filter(raw => {
    const content = code(raw)
    const head = content.match(HEADER)
    if (head) section = head[1].trim().toLowerCase()
    if (!content || head) return true
    const drop = keys.has(`[${section}] ${content.split('=')[0].trim().toLowerCase()}`)
    ;(drop ? emptied : filled).add(section)
    return !drop
  })
  return lines.filter(raw => {
    const name = code(raw).match(HEADER)?.[1].trim().toLowerCase()
    return !(kept && emptied.has(name) && !filled.has(name) && !kept.has(name))
  }).join(eol)
}

// Adds one mod's changes to the merged text; a saved choice beats the mod's value
function mergeInto (mergedText, originalText, modText, choices = {}, skip = () => false, drop = new Set()) {
  const changes = diff(originalText, modText).changes
  for (const [key, setting] of changes) {
    if (skip(key, setting)) changes.delete(key)
    else if (choices[key] !== undefined) changes.set(key, { ...setting, value: choices[key] })
  }
  const applied = apply(mergedText, changes)
  if (!drop.size) return applied
  const headers = modText.split(/\r?\n/).map(line => code(line).match(HEADER)?.[1].trim().toLowerCase())
  return remove(applied, drop, new Set(headers.filter(Boolean)))
}

module.exports = { parse, diff, apply, remove, conflicts, mergeInto, same }
