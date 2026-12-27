const { createHash } = require('crypto')
const fs = require('fs').promises
const path = require('path')
const { openArchive } = require('./xrdb')

const MANIFEST = 'xray-script-patches.json'
const SCRIPT = /^[a-z0-9_][a-z0-9_-]*\.script$/
const PAYLOAD = /^payload[\\/]([a-z0-9_][a-z0-9_-]*)\.(script|xml)$/

async function install (files, extracted, gameDir, game) {
  if (!gameDir) throw new Error(`Find the ${game.short} EE installation in Vortex before installing this patch.`)
  const manifest = JSON.parse(await fs.readFile(path.join(extracted, MANIFEST), 'utf8'))
  if (manifest?.format !== 1 || !Array.isArray(manifest.patches) || manifest.patches.length === 0) {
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
    if (!asset) throw new Error(`Unexpected file in script patch: ${file}`)
    const folder = asset[2] === 'script' ? 'scripts' : path.join(game.configDir, 'ui')
    instructions.push({ type: 'copy', source: file, destination: destination(folder, `${asset[1]}.${asset[2]}`) })
  }

  const patched = []
  const db = openArchive(path.join(gameDir, 'resources', 'configs.db'))
  try {
    for (const patch of manifest.patches) {
      if (typeof patch?.file !== 'string' || !SCRIPT.test(patch.file) ||
          typeof patch.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(patch.sha256) ||
          !Number.isSafeInteger(patch.offset) || patch.offset < 0 ||
          typeof patch.insert !== 'string' || !/^[\t\r\n -~]+$/.test(patch.insert)) {
        throw new Error(`Invalid script patch in ${MANIFEST}.`)
      }
      const key = `gamedata/scripts/${patch.file}`
      const target = destination('scripts', patch.file)
      if (!db.has(key)) throw new Error(`The game archive has no stock ${patch.file}.`)
      const original = db.read(key)
      if (createHash('sha256').update(original).digest('hex') !== patch.sha256) {
        throw new Error(`Stock ${patch.file} does not match this patch. Check the supported game version on the mod page.`)
      }
      if (patch.offset > original.length) throw new Error(`Invalid patch offset for ${patch.file}.`)
      const data = Buffer.concat([original.subarray(0, patch.offset), Buffer.from(patch.insert, 'ascii'), original.subarray(patch.offset)])
      patched.push({ name: patch.file, data, target })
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
