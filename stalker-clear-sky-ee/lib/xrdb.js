// Reads the game's X-Ray .db archives (read only)
const fs = require('fs')

// Okumura LZHUF, used by X-Ray for the file table
function lzhuf (src) {
  const N = 4096, F = 60, THRESHOLD = 2, N_CHAR = 256 - THRESHOLD + F, T = N_CHAR * 2 - 1, R = T - 1
  const size = src.readUInt32LE(0)
  const out = Buffer.alloc(size)
  let pos = 4, bits = 0, count = 0
  const bit = () => {
    if (!count) { bits = pos < src.length ? src[pos++] : 0; count = 8 }
    return (bits >> --count) & 1
  }
  const byte = () => { let v = 0; for (let i = 0; i < 8; i++) v = (v << 1) | bit(); return v }
  const dCode = [], dLen = []
  let code = 0
  for (const [codes, repeat, len] of [[1, 32, 3], [3, 16, 4], [8, 8, 5], [12, 4, 6], [24, 2, 7], [16, 1, 8]]) {
    for (let c = 0; c < codes; c++, code++) for (let r = 0; r < repeat; r++) { dCode.push(code); dLen.push(len) }
  }
  const freq = new Int32Array(T + 1), prnt = new Int32Array(T + N_CHAR), son = new Int32Array(T)
  for (let i = 0; i < N_CHAR; i++) { freq[i] = 1; son[i] = i + T; prnt[i + T] = i }
  for (let i = 0, j = N_CHAR; j <= R; i += 2, j++) { freq[j] = freq[i] + freq[i + 1]; son[j] = i; prnt[i] = prnt[i + 1] = j }
  freq[T] = 0xffff
  prnt[R] = 0

  function reconst () {
    let j = 0
    for (let i = 0; i < T; i++) if (son[i] >= T) { freq[j] = (freq[i] + 1) >> 1; son[j] = son[i]; j++ }
    for (let i = 0, n = N_CHAR; n < T; i += 2, n++) {
      const f = freq[i] + freq[i + 1]
      let k = n - 1
      while (f < freq[k]) k--
      k++
      freq.copyWithin(k + 1, k, n); freq[k] = f
      son.copyWithin(k + 1, k, n); son[k] = i
    }
    for (let i = 0; i < T; i++) {
      const k = son[i]
      if (k >= T) prnt[k] = i
      else prnt[k] = prnt[k + 1] = i
    }
  }

  function update (c) {
    if (freq[R] === 0x4000) reconst()
    c = prnt[c + T]
    do {
      const k = ++freq[c]
      let l = c + 1
      if (k > freq[l]) {
        while (k > freq[++l]);
        l--
        freq[c] = freq[l]; freq[l] = k
        const i = son[c]; prnt[i] = l; if (i < T) prnt[i + 1] = l
        const j = son[l]; son[l] = i; prnt[j] = c; if (j < T) prnt[j + 1] = c
        son[c] = j
        c = l
      }
      c = prnt[c]
    } while (c !== 0)
  }

  const ring = Buffer.alloc(N, 0x20)
  let r = N - F, n = 0
  while (n < size) {
    let c = son[R]
    while (c < T) c = son[c + bit()]
    c -= T
    update(c)
    if (c < 256) {
      out[n++] = ring[r] = c
      r = (r + 1) & (N - 1)
    } else {
      let i = byte()
      const high = dCode[i] << 6
      for (let j = dLen[i] - 2; j > 0; j--) i = (i << 1) | bit()
      const from = (r - (high | (i & 0x3f)) - 1) & (N - 1)
      const len = c - 255 + THRESHOLD
      for (let k = 0; k < len && n < size; k++) {
        out[n++] = ring[r] = ring[(from + k) & (N - 1)]
        r = (r + 1) & (N - 1)
      }
    }
  }
  return out
}

function readTable (fd, unscramble = data => data) {
  const total = fs.fstatSync(fd).size
  for (let o = 0; o + 8 <= total;) {
    const h = Buffer.alloc(8)
    fs.readSync(fd, h, 0, 8, o)
    const id = h.readUInt32LE(0), len = h.readUInt32LE(4)
    if ((id & 0x7fffffff) === 1) {
      const data = Buffer.alloc(len)
      fs.readSync(fd, data, 0, len, o + 8)
      const table = id >>> 31 ? lzhuf(unscramble(data)) : data
      const files = []
      for (let p = 0; p < table.length;) {
        const n = table.readUInt16LE(p)
        const name = table.toString('latin1', p + 14, p + 14 + n - 16)
        files.push({ name, size: table.readUInt32LE(p + 2), packed: table.readUInt32LE(p + 6), crc: table.readUInt32LE(p + 10), offset: table.readUInt32LE(p + 14 + n - 16) })
        p += 2 + n
      }
      return files
    }
    o += 8 + len
  }
  throw new Error('no file table')
}

// The game's own copy of each file, keyed by lowercase path such as gamedata/configs/system.ltx
// old: how to read the original Shadow of Chernobyl's archives, see tools/soc_archive.js
function openArchive (db, old = {}) {
  const fd = fs.openSync(db, 'r')
  const entries = new Map()
  for (const f of readTable(fd, old.unscramble)) {
    if (f.size) entries.set('gamedata/' + f.name.replace(/\\/g, '/').toLowerCase(), f)
  }
  return {
    has: name => entries.has(name),
    names: () => [...entries.keys()],
    read (name) {
      const f = entries.get(name)
      const raw = Buffer.alloc(f.packed)
      fs.readSync(fd, raw, 0, f.packed, f.offset)
      if (f.size === f.packed) return raw
      if (!old.unpack) throw new Error('Compressed file in configs.db is not supported: ' + name)
      return old.unpack(raw, f.size)
    },
    close: () => fs.closeSync(fd)
  }
}

module.exports = { openArchive }
