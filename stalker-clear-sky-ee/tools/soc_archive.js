// The original Shadow of Chernobyl scrambles its archive tables and LZO-compresses files.
// Only the snapshot tool needs this, so it is not part of the extension.
const next = s => (Math.imul(s, 0x8088405) + 1) >>> 0

// keys of the worldwide release
function unscramble (data) {
  const enc = Array.from({ length: 256 }, (_, i) => i)
  const dec = []
  let s = 0x5bbc4b
  for (let i = 4 * 256; i; i--) {
    s = next(s)
    const a = s >>> 24
    let b
    do { s = next(s); b = s >>> 24 } while (a === b)
    ;[enc[a], enc[b]] = [enc[b], enc[a]]
  }
  enc.forEach((v, i) => { dec[v] = i })
  s = 0x16eb2eb
  return Buffer.from(data.map(byte => { s = next(s); return dec[byte ^ (s >>> 24)] }))
}

// LZO1X decompression
function unpack (src, size) {
  const out = Buffer.alloc(size)
  let ip = 0
  let op = 0
  const literals = n => { src.copy(out, op, ip, ip + n); ip += n; op += n }
  // byte by byte: a match may overlap what it is writing
  const match = (dist, n) => { for (let i = 0; i < n; i++, op++) out[op] = out[op - dist] }
  const long = base => { let n = 0; while (src[ip] === 0) { n += 255; ip++ } return n + base + src[ip++] }
  // state: literals copied by the last instruction, 4 meaning a long run
  let state = 0
  if (src[0] > 17) {
    const n = src[ip++] - 17
    literals(n)
    state = n < 4 ? n : 4
  }
  while (ip < src.length) {
    const t = src[ip++]
    let len, dist, trailing
    if (t < 16) {
      if (state === 0) {
        literals((t || long(15)) + 3)
        state = 4
        continue
      }
      dist = (t >> 2) + (src[ip++] << 2) + (state === 4 ? 2049 : 1)
      len = state === 4 ? 3 : 2
      trailing = t & 3
    } else if (t >= 64) {
      dist = ((t >> 2) & 7) + (src[ip++] << 3) + 1
      len = (t >> 5) + 1
      trailing = t & 3
    } else {
      const small = t >= 32
      len = ((t & (small ? 31 : 7)) || long(small ? 31 : 7)) + 2
      const low = src.readUInt16LE(ip)
      ip += 2
      dist = small ? (low >> 2) + 1 : ((t & 8) << 11) + (low >> 2) + 16384
      // this distance marks the end of the stream
      if (dist === 16384 && !small) break
      trailing = low & 3
    }
    match(dist, len)
    literals(trailing)
    state = trailing
  }
  if (op !== size) throw new Error(`LZO: got ${op} bytes, expected ${size}`)
  return out
}

module.exports = { unscramble, unpack }
