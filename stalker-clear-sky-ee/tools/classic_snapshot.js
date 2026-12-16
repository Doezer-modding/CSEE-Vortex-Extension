// Rebuilds lib/classic-data.json.gz. Needs both games installed; players need neither.
// node tools/classic_snapshot.js "<Clear Sky folder>" "<Enhanced Edition folder>"
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')
const { DATA } = require('../lib/classic')
const { facts } = require('../lib/conflicts')
const { openArchive } = require('../lib/xrdb')

const [classicDir, enhancedDir] = process.argv.slice(2)
if (!enhancedDir) throw new Error('usage: classic_snapshot.js <classic folder> <enhanced folder>')

const enhanced = openArchive(path.join(enhancedDir, 'resources', 'configs.db'))
// a later patch replaces what configs.db has
const patches = path.join(classicDir, 'patches')
const classic = [path.join(classicDir, 'resources', 'configs.db'),
  ...fs.readdirSync(patches).filter(f => /\.db$/i.test(f)).sort().map(f => path.join(patches, f))
].map(openArchive).reverse()

const files = {}
for (const file of enhanced.names().filter(f => /\.(ltx|script|xml)$/.test(f)).sort()) {
  const source = classic.find(a => a.has(file))
  if (!source) continue
  const entry = facts(file, enhanced.read(file).toString('latin1'), source.read(file).toString('latin1'))
  if (entry.was.length || entry.added.length || entry.changed.length) files[file] = entry
}
fs.writeFileSync(DATA, zlib.gzipSync(JSON.stringify(files), { level: 9 }))
console.log(Object.keys(files).length, 'files,', fs.statSync(DATA).size, 'bytes')
