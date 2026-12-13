import type { AlertVersion } from '@/lib/alert-history'

export interface Lane {
  /** Title shown for the lane, with any prefix shared by every lane removed. */
  label: string
  /** Full titles in this lane. */
  titles: string[]
  /** Version numbers (1 = first recorded) and capture times. */
  ticks: { n: number; at: string }[]
}

/**
 * Versions grouped into lanes by title, so a status board that flips between
 * a few headlines reads as a few rows. Titles past the `max - 1` most common
 * share an "Other titles" lane.
 */
export function versionLanes(versions: AlertVersion[], max = 6): Lane[] {
  const total = versions.length
  const byTitle = new Map<string, { n: number; at: string }[]>()
  versions.forEach((v, i) => {
    const list = byTitle.get(v.title) ?? []
    list.push({ n: total - i, at: v.seenAt })
    byTitle.set(v.title, list)
  })
  const ranked = [...byTitle.entries()].sort((a, b) => b[1].length - a[1].length)
  const keep = ranked.length <= max ? ranked : ranked.slice(0, max - 1)
  const rest = ranked.length <= max ? [] : ranked.slice(max - 1)
  const prefix = sharedPrefix(keep.map(([t]) => t))
  const lanes: Lane[] = keep.map(([title, ticks]) => ({ label: title.slice(prefix.length) || title, titles: [title], ticks }))
  if (rest.length > 0) {
    lanes.push({ label: `${rest.length} other titles`, titles: rest.map(([t]) => t), ticks: rest.flatMap(([, t]) => t) })
  }
  return lanes
}

/** Common leading text that ends at a colon or dash, such as "Paradise Road Status: ". */
function sharedPrefix(titles: string[]): string {
  if (titles.length < 2) return ''
  let p = titles[0]
  for (const t of titles.slice(1)) while (!t.startsWith(p)) p = p.slice(0, -1)
  const m = p.match(/^.*?[:\-–—]\s*/)
  return m ? m[0] : ''
}
