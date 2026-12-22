import type { AlertVersion } from '@/lib/alert-history'
import { categoryKey, type CategoryKey } from '@/lib/categories'
import { diffStats, wordDiff } from '@/lib/word-diff'

export interface LaneTick {
  n: number
  at: string
  /** Words added vs previous version (0 for initial version). */
  added: number
  /** Words removed vs previous version (0 for initial version). */
  removed: number
  /** True when the alert's category changed on this version. */
  catChanged: boolean
  /** Alert category at this version. */
  category: CategoryKey
  /** Full title of this version for hover readout. */
  title: string
}

export interface Lane {
  /** Title shown for the lane, with any prefix shared by every lane removed. */
  label: string
  /** Full titles in this lane. */
  titles: string[]
  /** Version numbers (1 = first recorded) and capture times with edit magnitude. */
  ticks: LaneTick[]
}

/**
 * Versions grouped into lanes by title, so a status board that flips between
 * a few headlines reads as a few rows. Titles past the `max - 1` most common
 * share an "Other titles" lane.
 */
export function versionLanes(versions: AlertVersion[], max = 6): Lane[] {
  const total = versions.length
  const byTitle = new Map<string, LaneTick[]>()
  versions.forEach((v, i) => {
    const prev = versions[i + 1]
    let added = 0
    let removed = 0
    let catChanged = false
    if (prev) {
      const bodyDiff = wordDiff(prev.description, v.description)
      const titleDiff = prev.title !== v.title ? wordDiff(prev.title, v.title) : []
      const stats = diffStats([...bodyDiff, ...titleDiff])
      added = stats.added
      removed = stats.removed
      catChanged = (prev.category ?? '') !== (v.category ?? '')
    }
    const list = byTitle.get(v.title) ?? []
    list.push({
      n: total - i,
      at: v.seenAt,
      added,
      removed,
      catChanged,
      category: categoryKey(v.category),
      title: v.title,
    })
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
