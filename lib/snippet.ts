/** A window of `text` around the first match of `phrase`, split into plain and matched parts. */
export function snippet(text: string, phrase: string, radius = 120): { text: string; match: boolean }[] | null {
  const flat = text.replace(/\s+/g, ' ').trim()
  const needle = phrase.trim().toLowerCase()
  if (!needle) return null
  const at = flat.toLowerCase().indexOf(needle)
  if (at < 0) return null
  let start = Math.max(0, at - radius)
  let end = Math.min(flat.length, at + needle.length + radius)
  if (start > 0) start = flat.indexOf(' ', start) + 1 || start
  if (end < flat.length) end = flat.lastIndexOf(' ', end) > at + needle.length ? flat.lastIndexOf(' ', end) : end
  const window = flat.slice(start, end)
  const parts: { text: string; match: boolean }[] = []
  const lower = window.toLowerCase()
  let i = 0
  for (;;) {
    const j = lower.indexOf(needle, i)
    if (j < 0) break
    if (j > i) parts.push({ text: window.slice(i, j), match: false })
    parts.push({ text: window.slice(j, j + needle.length), match: true })
    i = j + needle.length
  }
  if (i < window.length) parts.push({ text: window.slice(i), match: false })
  if (start > 0) parts.unshift({ text: '… ', match: false })
  if (end < flat.length) parts.push({ text: ' …', match: false })
  return parts
}
