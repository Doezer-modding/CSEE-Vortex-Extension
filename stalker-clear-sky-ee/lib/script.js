// Line-based three-way merge of .script files against the game's own copy.
// Text is handled as latin1, like the .ltx merge, so the game's cp1251 bytes survive untouched.
const MAX_EDITS = 1000

const split = text => text.split(/\r?\n/)

// Myers diff: the base ranges [start, end) a mod replaces, each with the lines it puts there.
// null when the files differ too much to compare cheaply.
function hunks (base, mod) {
  const n = base.length
  const m = mod.length
  const max = Math.min(n + m, MAX_EDITS)
  let v = new Int32Array(2 * max + 3)
  const trace = []
  let found = -1
  for (let d = 0; d <= max && found < 0; d++) {
    trace.push(v.slice())
    for (let k = -d; k <= d; k += 2) {
      let x = (k === -d || (k !== d && v[k - 1 + max + 1] < v[k + 1 + max + 1])) ? v[k + 1 + max + 1] : v[k - 1 + max + 1] + 1
      let y = x - k
      while (x < n && y < m && base[x] === mod[y]) { x++; y++ }
      v[k + max + 1] = x
      if (x >= n && y >= m) { found = d; break }
    }
  }
  if (found < 0) return null
  // walk back to list each base line as kept or not, and the mod lines inserted before it
  const keep = []
  let x = n
  let y = m
  for (let d = found; d > 0; d--) {
    v = trace[d]
    const k = x - y
    const prev = (k === -d || (k !== d && v[k - 1 + max + 1] < v[k + 1 + max + 1])) ? k + 1 : k - 1
    const px = v[prev + max + 1]
    const py = px - prev
    while (x > px && y > py) keep.push({ x: --x, y: --y })
    x = px
    y = py
  }
  while (x > 0 && y > 0) keep.push({ x: --x, y: --y })
  keep.reverse()
  const out = []
  let bx = 0
  let my = 0
  for (const pair of [...keep, { x: n, y: m }]) {
    if (pair.x > bx || pair.y > my) out.push({ start: bx, end: pair.x, lines: mod.slice(my, pair.y) })
    bx = pair.x + 1
    my = pair.y + 1
  }
  return out
}

const same = (a, b) => a.start === b.start && a.end === b.end && a.lines.join('\n') === b.lines.join('\n')

// a holds b's lines in one block
const holds = (a, b) => b.lines.length <= a.lines.length && a.lines.some((_, i) =>
  b.lines.every((line, j) => a.lines[i + j] === line))

// Two pure insertions at the same place: one copy when they match or one holds the other,
// else both in deployment order. Anything else touching the same lines is left to the user.
function combine (earlier, later) {
  if (same(earlier, later)) return earlier
  if (earlier.start !== earlier.end || later.start !== later.end || earlier.start !== later.start) return null
  if (holds(earlier, later)) return earlier
  if (holds(later, earlier)) return later
  return { ...earlier, lines: [...earlier.lines, ...later.lines] }
}

// The lines of base with the changes of both, or null when they overlap
function merge3 (base, merged, mod) {
  const a = hunks(base, merged)
  const b = hunks(base, mod)
  if (!a || !b) return null
  const all = [...a.map(h => ({ ...h, rank: 0 })), ...b.map(h => ({ ...h, rank: 1 }))]
    .sort((p, q) => p.start - q.start || p.end - q.end || p.rank - q.rank)
  const kept = []
  for (const h of all) {
    const last = kept[kept.length - 1]
    // ranges sharing or touching a base line overlap
    if (last && h.start <= last.end) {
      const joined = combine(last, h)
      if (!joined) return null
      kept[kept.length - 1] = joined
    } else kept.push(h)
  }
  const out = []
  let at = 0
  for (const h of kept) {
    out.push(...base.slice(at, h.start), ...h.lines)
    at = h.end
  }
  out.push(...base.slice(at))
  return out
}

// Adds one mod's changes to the merged text, keeping its line endings. null when they overlap.
function mergeInto (mergedText, originalText, modText) {
  const lines = merge3(split(originalText), split(mergedText), split(modText))
  if (!lines) return null
  return lines.join(mergedText.includes('\r\n') ? '\r\n' : '\n')
}

// texts: each mod's copy in deployment order. { text } merged, or { conflict } with the
// index of the first copy whose changes overlap the ones before it.
function mergeAll (originalText, texts) {
  let text = originalText
  for (const [i, own] of texts.entries()) {
    const next = mergeInto(text, originalText, own)
    if (next === null) return { conflict: i }
    text = next
  }
  return { text }
}

module.exports = { hunks, merge3, mergeInto, mergeAll }
