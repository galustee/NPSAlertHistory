/**
 * Group items by collector run: captures within `gapMs` of the previous one
 * belong to the same run. Input must be sorted newest first.
 */
export function groupByRun<T>(items: T[], at: (item: T) => string, gapMs = 5 * 60_000): { at: string; items: T[] }[] {
  const out: { at: string; items: T[] }[] = []
  let prev = Infinity
  for (const item of items) {
    const t = Date.parse(at(item))
    const last = out[out.length - 1]
    if (last && prev - t <= gapMs) last.items.push(item)
    else out.push({ at: at(item), items: [item] })
    prev = t
  }
  return out
}
