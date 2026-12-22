// Arranges one day of alerts for reading.

import { categoryKey, type CategoryKey } from '@/lib/categories'
import { isHolidayNotice } from '@/lib/causes'
import type { DayPark, DayPosting, DayRewording } from '@/lib/queries'
import { diffExcerpt, wordDiff, type DiffSegment } from '@/lib/word-diff'

export interface PostingGroup extends DayPosting {
  /** Every park that posted exactly these words that day. */
  parks: (DayPark & { npsAlertId: string })[]
}

const SEVERITY: Record<CategoryKey, number> = { danger: 0, closure: 1, caution: 2, info: 3, other: 4 }

/** One entry per distinct wording: neighbouring parks often post the same notice. */
function mergeSameWording(posted: DayPosting[]): PostingGroup[] {
  const groups = new Map<string, PostingGroup>()
  for (const p of posted) {
    const key = JSON.stringify([p.title, p.description, p.category])
    const park = { ...p.park, npsAlertId: p.npsAlertId }
    const group = groups.get(key)
    if (group) {
      // A park sometimes posts the same words twice in a day.
      if (!group.parks.some((q) => q.code === park.code)) group.parks.push(park)
    } else groups.set(key, { ...p, parks: [park] })
  }
  return [...groups.values()]
}

/** Notices to read in full, most severe first, and holiday closures, which are listed by title only. */
export function arrangePostings(posted: DayPosting[]): { notices: PostingGroup[]; holidays: PostingGroup[] } {
  const groups = mergeSameWording(posted)
  const rank = (g: PostingGroup) => SEVERITY[categoryKey(g.category)] + (g.cause === 'other' ? 0.5 : 0)
  return {
    notices: groups
      .filter((g) => !isHolidayNotice(g.title))
      .sort((a, b) => rank(a) - rank(b) || a.parks[0].name.localeCompare(b.parks[0].name)),
    holidays: groups
      .filter((g) => isHolidayNotice(g.title))
      .sort((a, b) => a.parks[0].name.localeCompare(b.parks[0].name)),
  }
}

const DATE_WORD =
  /^[^\p{L}\p{N}]*(?:\S*\d\S*|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:mon|tue|wed|thu|thur|fri|sat|sun)|january|february|march|april|may|june|july|august|september|october|november|december|(?:jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)|a\.?m|p\.?m|noon|midnight|today|tomorrow|tonight|through|until|to|at|on|and)?[^\p{L}\p{N}]*$/iu

/** True when every changed word is a date, a time or a number. */
export function onlyDatesChanged(segments: DiffSegment[]): boolean {
  const changed = segments.filter((s) => s.kind !== 'same').flatMap((s) => s.text.split(/\s+/).filter(Boolean))
  return changed.length > 0 && changed.every((w) => DATE_WORD.test(w))
}

export interface RewordingView extends DayRewording {
  title: DiffSegment[]
  text: DiffSegment[]
}

/** Rewordings that say something new, and those where only a date or time moved on. */
export function arrangeRewordings(reworded: DayRewording[]): { changed: RewordingView[]; dates: DayRewording[] } {
  const changed: RewordingView[] = []
  const dates: DayRewording[] = []
  for (const r of reworded) {
    const title = wordDiff(r.before.title, r.after.title)
    const text = wordDiff(r.before.description, r.after.description)
    const moved = [...title, ...text].some((s) => s.kind !== 'same')
    if (!moved && r.before.category === r.after.category) continue
    if (moved && r.before.category === r.after.category && onlyDatesChanged([...title, ...text])) dates.push(r)
    else changed.push({ ...r, title, text: diffExcerpt(text, 14, 60) })
  }
  const byPark = (a: DayRewording, b: DayRewording) => a.park.name.localeCompare(b.park.name)
  return { changed: changed.sort(byPark), dates: dates.sort(byPark) }
}
