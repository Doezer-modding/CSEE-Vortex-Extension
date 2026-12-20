// Rebuilds lib/classic-data.json.gz. Needs both games installed; players need neither.
// node tools/classic_snapshot.js "<Clear Sky folder>" "<Enhanced Edition folder>"
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')
const { DATA } = require('../lib/classic')
const { facts } = require('../lib/conflicts')
const { openArchive } = require('../lib/xrdb')
const soc = require('./soc_archive')

const [classicDir, enhancedDir] = process.argv.slice(2)
if (!enhancedDir) throw new Error('usage: classic_snapshot.js <classic folder> <enhanced folder>')

const enhanced = openArchive(path.join(enhancedDir, 'resources', 'configs.db'))
// third argument: where to write, for the other games
const output = process.argv[4] || DATA
// a later archive replaces what an earlier one has
const list = (dir, pattern) => fs.readdirSync(dir).filter(f => pattern.test(f)).sort().map(f => path.join(dir, f))
// Shadow of Chernobyl keeps scrambled gamedata.db* in its root, the other two plain .db files
const classic = (list(classicDir, /^gamedata\.db/i).length
  ? list(classicDir, /^gamedata\.db/i).map(db => openArchive(db, soc))
  : [path.join(classicDir, 'resources', 'configs.db'), ...list(path.join(classicDir, 'patches'), /\.db$/i)].map(db => openArchive(db))
).reverse()

const files = {}
for (const file of enhanced.names().filter(f => /\.(ltx|script|xml)$/.test(f)).sort()) {
  const source = classic.find(a => a.has(file))
  if (!source) continue
  const entry = facts(file, enhanced.read(file).toString('latin1'), source.read(file).toString('latin1'))
  if (entry.was.length || entry.added.length || entry.changed.length) files[file] = entry
}
fs.writeFileSync(output, zlib.gzipSync(JSON.stringify(files), { level: 9 }))
console.log(Object.keys(files).length, 'files,', fs.statSync(output).size, 'bytes')
