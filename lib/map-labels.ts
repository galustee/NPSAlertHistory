import { placeName } from '@/lib/park-names'

type Box = { x0: number; x1: number; y0: number; y1: number }
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0

type LabelPark = { code: string; name: string; x: number; y: number; count: number }

/** Names for the parks with the most alerts, only where they cover no other circle or name. */
export function placeLabels(
  parks: LabelPark[],
  view: { x: number; y: number; w: number; h: number },
  radius: (v: number) => number,
  size: number,
  limit: number
) {
  const circle = (p: LabelPark): Box => {
    const r = radius(p.count)
    return { x0: p.x - r, x1: p.x + r, y0: p.y - r, y1: p.y + r }
  }
  const taken: Box[] = []
  const out: { code: string; text: string; x: number; y: number; anchor: 'start' | 'end' }[] = []
  for (const p of parks) {
    if (out.length >= limit) break
    const text = placeName(p.name)
    const gap = radius(p.count) + size * 0.35
    const width = text.length * size * 0.53
    for (const anchor of ['start', 'end'] as const) {
      const x = anchor === 'start' ? p.x + gap : p.x - gap
      const x0 = anchor === 'start' ? x : x - width
      const box = { x0, x1: x0 + width, y0: p.y - size * 0.5, y1: p.y + size * 0.5 }
      if (box.x0 < view.x || box.x1 > view.x + view.w || box.y0 < view.y || box.y1 > view.y + view.h) continue
      if (taken.some((b) => overlaps(box, b))) continue
      if (parks.some((q) => q.code !== p.code && overlaps(box, circle(q)))) continue
      taken.push(box)
      out.push({ code: p.code, text, x, y: p.y + size * 0.34, anchor })
      break
    }
  }
  return out
}
