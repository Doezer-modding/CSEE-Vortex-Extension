const { createHash } = require('crypto')
const fs = require('fs').promises
const path = require('path')
const { openArchive } = require('./xrdb')

const MANIFEST = 'xray-script-patches.json'
const SCRIPT = /^[a-z0-9_][a-z0-9_-]*\.script$/
const PAYLOAD = /^payload[\\/]([a-z0-9_][a-z0-9_-]*)\.(script|xml)$/
const TEXT = /^payload[\\/]text[\\/]([a-z][a-z0-9_]*)[\\/]([a-z0-9_][a-z0-9_-]*\.xml)$/

async function install (files, extracted, gameDir, game) {
  if (!gameDir) throw new Error(`Find the ${game.short} EE installation in Vortex before installing this patch.`)
  const manifest = JSON.parse(await fs.readFile(path.join(extracted, MANIFEST), 'utf8'))
  if (![1, 2].includes(manifest?.format) || !Array.isArray(manifest.patches) || manifest.patches.length === 0) {
    throw new Error(`Invalid or unsupported ${MANIFEST} format.`)
  }

  const destinations = new Set()
  function destination (folder, name) {
    const target = path.join('gamedata', folder, name)
    if (destinations.has(target)) throw new Error(`Duplicate patch destination: ${target}`)
    destinations.add(target)
    return target
  }
  const instructions = []
  for (const file of files) {
    if (file === MANIFEST || file === 'README.txt' || /[\\/]$/.test(file)) continue
    const asset = PAYLOAD.exec(file)
    const text = manifest.format === 2 && TEXT.exec(file)
    if (text) {
      instructions.push({ type: 'copy', source: file, destination: destination(path.join(game.configDir, 'text', text[1]), text[2]) })
      continue
    }
    if (!asset) throw new Error(`Unexpected file in script patch: ${file}`)
    const folder = asset[2] === 'script' ? 'scripts' : path.join(game.configDir, 'ui')
    instructions.push({ type: 'copy', source: file, destination: destination(folder, `${asset[1]}.${asset[2]}`) })
  }

  const patched = []
  const db = openArchive(path.join(gameDir, 'resources', 'configs.db'))
  try {
    for (const patch of manifest.patches) {
      if (typeof patch?.file !== 'string' || !SCRIPT.test(patch.file) ||
          typeof patch.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(patch.sha256)) {
        throw new Error(`Invalid script patch in ${MANIFEST}.`)
      }
      const key = `gamedata/scripts/${patch.file}`
      const target = destination('scripts', patch.file)
      if (!db.has(key)) throw new Error(`The game archive has no stock ${patch.file}.`)
      const original = db.read(key)
      if (createHash('sha256').update(original).digest('hex') !== patch.sha256) {
        throw new Error(`Stock ${patch.file} does not match this patch. Check the supported game version on the mod page.`)
      }
      const inserts = manifest.format === 1 ? [patch] : patch.inserts
      if (!Array.isArray(inserts) || inserts.length === 0) throw new Error(`Missing inserts for ${patch.file}.`)
      const parts = []
      let previous = -1
      for (const entry of inserts) {
        if (!Number.isSafeInteger(entry?.offset) || entry.offset <= previous || entry.offset > original.length) {
          throw new Error(`Invalid or out-of-order patch offset for ${patch.file}.`)
        }
        if (typeof entry.insert !== 'string' || !/^[\t\r\n -~]+$/.test(entry.insert)) {
          throw new Error(`Invalid insertion text for ${patch.file}.`)
        }
        parts.push(original.subarray(Math.max(previous, 0), entry.offset), Buffer.from(entry.insert, 'ascii'))
        previous = entry.offset
      }
      parts.push(original.subarray(previous))
      patched.push({ name: patch.file, data: Buffer.concat(parts), target })
    }
  } finally {
    db.close()
  }

  // Stage generated files inside Vortex's temporary extraction folder, not the game.
  const stage = path.basename(await fs.mkdtemp(path.join(extracted, 'script-patches-')))
  for (const { name, data, target } of patched) {
    const source = path.join(stage, name)
    await fs.writeFile(path.join(extracted, source), data, { flag: 'wx' })
    instructions.push({ type: 'copy', source, destination: target })
  }
  return { instructions }
}

module.exports = { MANIFEST, install }
