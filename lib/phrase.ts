/**
 * A case-insensitive matcher for a search phrase. Up to three letters it has
 * to start a word, or "ice" would find every "office" and "service".
 */
export function phrasePattern(phrase: string, flags = 'iu'): RegExp {
  const text = phrase.trim()
  const escaped = text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
  return new RegExp(text.length <= 3 ? `(?<![\\p{L}\\p{N}])${escaped}` : escaped, flags)
}
