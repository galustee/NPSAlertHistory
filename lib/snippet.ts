import { phrasePattern } from '@/lib/phrase'

/** A window of `text` around the first match of `phrase`, split into plain and matched parts. */
export function snippet(text: string, phrase: string, radius = 120): { text: string; match: boolean }[] | null {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (!phrase.trim()) return null
  const pattern = phrasePattern(phrase)
  const at = flat.search(pattern)
  if (at < 0) return null
  const length = phrase.trim().length
  let start = Math.max(0, at - radius)
  let end = Math.min(flat.length, at + length + radius)
  if (start > 0) start = flat.indexOf(' ', start) + 1 || start
  if (end < flat.length) end = flat.lastIndexOf(' ', end) > at + length ? flat.lastIndexOf(' ', end) : end
  const window = flat.slice(start, end)
  const parts: { text: string; match: boolean }[] = []
  let i = 0
  for (const m of window.matchAll(phrasePattern(phrase, 'giu'))) {
    if (m.index > i) parts.push({ text: window.slice(i, m.index), match: false })
    parts.push({ text: m[0], match: true })
    i = m.index + m[0].length
  }
  if (i < window.length) parts.push({ text: window.slice(i), match: false })
  if (start > 0) parts.unshift({ text: '… ', match: false })
  if (end < flat.length) parts.push({ text: ' …', match: false })
  return parts
}
