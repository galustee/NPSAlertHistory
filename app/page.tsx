import type { Metadata } from 'next'
import TitleBand from '@/app/components/TitleBand'
import HomeDashboard, { type DispatchItem } from '@/app/components/HomeDashboard'
import { getRecentChanges, getSiteIndex, type ChangeWithPark } from '@/lib/queries'
import { categoryKey } from '@/lib/categories'
import { getParkGeo } from '@/lib/park-locations'
import { historicalParkMapData } from '@/lib/park-map'
import { alertPath } from '@/lib/paths'
import { dayKey, formatClock, formatInstantDay } from '@/lib/time'
import { monthsBetween, RECORD_START_DAY } from '@/lib/timeline'
import { diffExcerpt, diffStats, wordDiff } from '@/lib/word-diff'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { alternates: { canonical: '/' } }

const DAY_MS = 24 * 60 * 60 * 1000
const fmt = (n: number) => n.toLocaleString('en-US')

function groupRecentChanges(changes: ChangeWithPark[]): DispatchItem[] {
  const seen = new Map<string, { primary: ChangeWithPark; parks: { code: string; name: string }[] }>()
  const order: string[] = []

  for (const c of changes) {
    // Collapse simultaneous identical cross-park alerts within the same hour bucket
    const hourKey = c.row.fetched_at.slice(0, 13)
    const key = `${hourKey}|${c.kind}|${c.row.category ?? ''}|${c.row.title}|${c.row.description ?? ''}`
    const existing = seen.get(key)
    if (existing) {
      if (!existing.parks.some((p) => p.code === c.park.code)) {
        existing.parks.push({ code: c.park.code, name: c.park.name })
      }
    } else {
      seen.set(key, { primary: c, parks: [{ code: c.park.code, name: c.park.name }] })
      order.push(key)
    }
  }

  const nowDay = dayKey(new Date())

  return order.map((key) => {
    const { primary: c, parks } = seen.get(key)!
    const prev = c.previous
    const bodyDiff = prev ? wordDiff(prev.description ?? '', c.row.description ?? '') : null
    const stats = bodyDiff ? diffStats(bodyDiff) : null
    const diffSegments = bodyDiff ? diffExcerpt(bodyDiff, 18) : null
    const desc = (c.row.description ?? '').trim()
    const excerptText = !diffSegments && desc ? (desc.length > 160 ? desc.slice(0, 159).trimEnd() + '…' : desc) : null

    const itemDay = dayKey(c.row.fetched_at)
    const timeLabel = itemDay === nowDay ? formatClock(c.row.fetched_at) : formatInstantDay(c.row.fetched_at)

    const statsLabel =
      stats && (stats.added > 0 || stats.removed > 0)
        ? `Edited · +${stats.added} −${stats.removed}w`
        : prev && prev.title !== c.row.title
          ? 'Title edited'
          : prev && prev.category !== c.row.category
            ? 'Category changed'
            : null

    return {
      id: c.row.id,
      href: alertPath(c.park.code, c.row.nps_alert_id, c.row.title),
      parks,
      title: c.row.title,
      category: c.row.category,
      categoryKey: categoryKey(c.row.category),
      kind: c.kind,
      seenAt: new Date(c.row.fetched_at).toISOString(),
      timeLabel,
      statsLabel,
      excerptText,
      diffSegments,
    }
  })
}

export default async function Home() {
  const [index, changes, geo] = await Promise.all([getSiteIndex(), getRecentChanges(60), getParkGeo()])
  const { parks, alerts, activeByCategory } = index
  const now = new Date().toISOString()
  const months = monthsBetween(RECORD_START_DAY.slice(0, 7), dayKey(now).slice(0, 7))
  const postedNow = parks.reduce((n, p) => n + p.activeAlerts, 0)

  const lastDay = changesSince(changes, DAY_MS)
  const rawDispatch = lastDay.length >= 5 ? lastDay : changes.slice(0, 24)
  const dispatch = groupRecentChanges(rawDispatch)
  const dispatchHeading = lastDay.length >= 5 ? 'Last 24 hours' : 'Latest changes'

  const mapData =
    geo.size > 0
      ? historicalParkMapData(parks, alerts, geo, now, RECORD_START_DAY, months)
      : { months, parks: [] }

  return (
    <>
      <TitleBand
        title="National Park alerts"
        aside={
          <span className="font-mono text-xs text-ink-muted tabular">
            {fmt(alerts.length)} archived · {fmt(postedNow)} active now
          </span>
        }
      >
        <p>Historical archive and live feed of alerts from the National Park Service.</p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-5 sm:px-8">
        <HomeDashboard
          activeByCategory={activeByCategory}
          mapParks={mapData.parks}
          months={mapData.months}
          dispatch={dispatch}
          dispatchHeading={dispatchHeading}
          parksForDatalist={parks.map((p) => ({ code: p.code, name: p.name }))}
        />
      </main>
    </>
  )
}

/** Changes first seen within the last `ms` milliseconds. */
function changesSince<T extends { row: { fetched_at: string } }>(changes: T[], ms: number): T[] {
  const since = Date.now() - ms
  return changes.filter((c) => new Date(c.row.fetched_at).getTime() >= since)
}
