const indexCache = new WeakMap()
const bucketCache = new WeakMap()

function buildIndex(wordlist) {
  let index = indexCache.get(wordlist)
  if (!index) {
    index = new Map(wordlist.map((w, i) => [w, i]))
    indexCache.set(wordlist, index)
  }
  return index
}

function buildBuckets(wordlist) {
  let buckets = bucketCache.get(wordlist)
  if (!buckets) {
    buckets = new Map()
    for (const w of wordlist) {
      const key = w.charAt(0)
      let arr = buckets.get(key)
      if (!arr) { arr = []; buckets.set(key, arr) }
      arr.push(w)
    }
    bucketCache.set(wordlist, buckets)
  }
  return buckets
}

// Prefix suggestions for the seed grid, scanned over the (cached) first-letter
// bucket instead of the whole 2048-word list on every keystroke.
export function wordSuggestions(wordlist, prefix, limit = 5) {
  const p = String(prefix || '').trim().toLowerCase()
  if (!p || !wordlist || !wordlist.length) return []
  const arr = buildBuckets(wordlist).get(p.charAt(0))
  if (!arr) return []
  const out = []
  for (const w of arr) {
    if (w.startsWith(p)) {
      out.push(w)
      if (out.length >= limit) break
    }
  }
  return out
}

function toBits(byteArray) {
  let out = ''
  for (const b of byteArray) out += b.toString(2).padStart(8, '0')
  return out
}

export async function validateMnemonic(wordsInput, wordlist) {
  const words = (wordsInput || []).map((w) => String(w || '').trim().toLowerCase())
  if (words.length !== 12 && words.length !== 24) {
    return { ok: false, error: 'Enter 12 or 24 words.' }
  }
  const list = wordlist || []
  if (!list.length) return { ok: false, error: 'Word list not loaded yet — please wait a moment.' }
  const index = buildIndex(list)
  const parts = []
  for (let i = 0; i < words.length; i++) {
    if (!words[i]) return { ok: false, error: 'Fill in all ' + words.length + ' words.' }
    const idx = index.get(words[i])
    if (idx === undefined) return { ok: false, error: 'Word ' + (i + 1) + ' is not in the BIP-39 wordlist.' }
    parts.push(idx.toString(2).padStart(11, '0'))
  }
  const allBits = parts.join('')
  const entropyBits = words.length === 12 ? 128 : 256
  const checksumBits = allBits.length - entropyBits
  const entropyBin = allBits.slice(0, entropyBits)
  const checksumBin = allBits.slice(entropyBits)
  const bytes = new Uint8Array(entropyBits / 8)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(entropyBin.slice(i * 8, i * 8 + 8), 2)
  }
  let hash
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return { ok: true }
    hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  } catch {
    return { ok: true }
  }
  const expected = toBits(hash).slice(0, checksumBits)
  if (expected !== checksumBin) return { ok: false, error: 'Checksum failed — double-check your words.' }
  return { ok: true }
}
