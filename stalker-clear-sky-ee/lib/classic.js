// Fingerprints of what differed between the original game and Enhanced Edition, so the
// original does not have to be installed. Built by tools/classic_snapshot.js.
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const DATA = path.join(__dirname, 'classic-data.json.gz')

const hash = text => crypto.createHash('sha1').update(text, 'latin1').digest('base64').slice(0, 8)

// one setting with its value; spacing does not matter to the game
const settingId = (key, setting) =>
  setting.value === null ? key : `${key}=${setting.value.replace(/\s+/g, '')}`

// load() -> file -> { was, added, changed } as sets of hashes, or null when there is no data
function load (file = DATA) {
  let files
  try {
    files = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)))
  } catch (err) {
    return null
  }
  return fromFacts(files)
}

function fromFacts (files) {
  return name => {
    const entry = Object.prototype.hasOwnProperty.call(files, name) && files[name]
    if (!entry) return null
    return Object.fromEntries(['was', 'added', 'changed'].map(k => [k, new Set(entry[k])]))
  }
}

// True when the mod's value is the original game's and Enhanced Edition's is another
const isLeftover = (facts, key, setting) => !!facts && facts.was.has(hash(settingId(key, setting)))

// True when the mod comes from the original game's Nexus page. An archive added from disk is
// filed under the active game, so the origin Vortex looked up from the file counts too.
function fromClassic (mod, state, classicId) {
  const info = state.persistent.downloads?.files?.[mod.archiveId]?.modInfo
  return [mod.attributes?.downloadGame, info?.meta?.domainName, info?.meta?.gameId, info?.nexus?.ids?.gameId]
    .includes(classicId) || (mod.attributes?.homepage || '').includes(`/${classicId}/`)
}

module.exports = { DATA, fromClassic, fromFacts, hash, isLeftover, load, settingId }
