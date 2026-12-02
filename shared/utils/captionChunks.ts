// Lyrics-style captions: a long narration line is split into short pieces
// (sentences, then clauses or word runs) that each fit on one caption line.
// The piece being said shows bright with the next one dimmed under it; as
// the voice moves on, the spoken piece slides up and away.

/** Splits `text` into pieces of at most `maxChars` (never mid-word). */
export function captionChunks(text: string, maxChars: number): string[] {
  const max = Math.max(12, Math.floor(maxChars))
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const sentences = clean.split(/(?<=[.!?…])\s+(?=\S)/)
  const out: string[] = []
  for (const sentence of sentences) {
    if (sentence.length <= max) { out.push(sentence); continue }
    // Too long: break at commas, semicolons, colons or dashes where the parts fit…
    const clauses = sentence.split(/(?<=[,;:])\s+|\s+(?=[–—]\s)/)
    for (const clause of clauses) {
      if (clause.length <= max) { pushJoined(out, clause, max, clauses.length > 1); continue }
      // …and otherwise by words.
      let line = ''
      for (const word of clause.split(' ')) {
        if (!line) line = word
        else if (line.length + 1 + word.length <= max) line += ' ' + word
        else { out.push(line); line = word }
      }
      if (line) out.push(line)
    }
  }
  return out
}

/** Short clauses of one sentence join back up while they still fit one line. */
function pushJoined(out: string[], clause: string, max: number, fromSplit: boolean) {
  const last = out[out.length - 1]
  if (fromSplit && last && !/[.!?…]$/.test(last) && last.length + 1 + clause.length <= max) {
    out[out.length - 1] = last + ' ' + clause
  } else {
    out.push(clause)
  }
}

/**
 * Which piece is being said when `frac` (0–1) of the line has played. Each
 * piece's share of the time follows its length, plus a short beat at the end
 * of a sentence for the pause a speaker takes there.
 */
export function chunkAt(chunks: string[], frac: number): number {
  if (chunks.length <= 1) return 0
  const weights = chunks.map(c => c.length + (/[.!?…]$/.test(c) ? 6 : 2))
  const total = weights.reduce((a, b) => a + b, 0)
  const at = Math.min(1, Math.max(0, frac)) * total
  let sum = 0
  for (let i = 0; i < weights.length; i++) {
    sum += weights[i]!
    if (at < sum) return i
  }
  return chunks.length - 1
}
