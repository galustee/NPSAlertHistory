import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import HomeDashboard, { type DispatchItem } from '@/app/components/HomeDashboard'
import type { MapParkItem } from '@/app/components/ParkMap'
import { getRecentChanges, getSiteIndex, type ChangeWithPark } from '@/lib/queries'
import { categoryKey } from '@/lib/categories'
import { mostEditedGroups, staleness } from '@/lib/insights'
import { getParkGeo } from '@/lib/park-locations'
import { parkMapData } from '@/lib/park-map'
import { alertPath, parkPath } from '@/lib/paths'
import { RECORD_START_DAY } from '@/lib/timeline'
import { dayKey, formatClock, formatDayKey, formatInstantDay } from '@/lib/time'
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

    return {
      id: c.row.id,
      href: alertPath(c.park.code, c.row.nps_alert_id),
      parks,
      title: c.row.title,
      category: c.row.category,
      categoryKey: categoryKey(c.row.category),
      kind: c.kind,
      seenAt: new Date(c.row.fetched_at).toISOString(),
      timeLabel,
      statsLabel: stats ? `Edited · +${stats.added} −${stats.removed}w` : null,
      excerptText,
      diffSegments,
    }
  })
}

export default async function Home() {
  const [index, changes, geo] = await Promise.all([getSiteIndex(), getRecentChanges(60), getParkGeo()])
  const { parks, alerts, activeByCategory } = index
  const postedNow = parks.reduce((n, p) => n + p.activeAlerts, 0)
  const parksWithAlerts = parks.filter((p) => p.activeAlerts > 0).length
  const now = new Date().toISOString()

  const lastDay = changesSince(changes, DAY_MS)
  const rawDispatch = lastDay.length >= 5 ? lastDay : changes.slice(0, 24)
  const dispatch = groupRecentChanges(rawDispatch)
  const dispatchHeading = lastDay.length >= 5 ? 'Last 24 hours' : 'Latest dispatch'

  const mapParks: MapParkItem[] =
    geo.size > 0
      ? parkMapData(parks, alerts, geo).map((p) => ({
          code: p.code,
          name: p.name,
          x: p.xy ? p.xy[0] : null,
          y: p.xy ? p.xy[1] : null,
          postedNow: p.postedNow,
          worst: p.worst,
          counts: p.counts,
          alerts: p.alerts,
          states: p.states,
          systemWide: p.systemWide,
        }))
      : []

  const stale = staleness(alerts, now)
  const topEdited = mostEditedGroups(alerts, 1)[0] ?? null
  const featuredPark = parks.find((p) => p.activeAlerts > 0) ?? parks[0] ?? null
  const july4 = `${new Date().getUTCFullYear()}-07-04`
  const lookupDate = july4 <= now.slice(0, 10) && july4 >= RECORD_START_DAY ? july4 : RECORD_START_DAY

  return (
    <>
      <TitleBand title="National Park alerts">
        <p className="tabular">
          {fmt(postedNow)} posted now at {fmt(parksWithAlerts)} parks. Every version recorded since {formatDayKey(RECORD_START_DAY)}.
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-7 sm:px-8">
        <HomeDashboard
          activeByCategory={activeByCategory}
          mapParks={mapParks}
          dispatch={dispatch}
          dispatchHeading={dispatchHeading}
          parksForDatalist={parks.map((p) => ({ code: p.code, name: p.name }))}
        />

        {/* Editorial Highlight Strip: What the archive reveals */}
        <section aria-labelledby="archive-highlights-heading" className="mt-10">
          <h2 id="archive-highlights-heading" className="mb-3 border-b-2 border-rule-strong pb-2 text-xl font-bold">
            What the archive reveals
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            <article className="flex flex-col justify-between border border-rule bg-surface p-4">
              <div>
                <p className="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-ink-muted">Alert longevity</p>
                <p className="mt-2 font-display text-3xl font-bold leading-none tabular">
                  {stale.unchanged180 > 0 ? fmt(stale.unchanged180) : fmt(alerts.length)}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  {stale.unchanged180 > 0
                    ? `Active alerts have gone 180+ days without a single edit — ${Math.round((stale.unchanged180 / Math.max(1, stale.postedNow)) * 100)}% of everything currently posted on NPS.gov.`
                    : `Distinct alerts archived across ${fmt(parks.length)} National Park Service units, preserving every wording change even after removal.`}
                </p>
              </div>
              <Link href="/numbers#staleness" className="mt-4 inline-block text-sm font-semibold no-underline hover:underline">
                Inspect alert age →
              </Link>
            </article>

            <article className="flex flex-col justify-between border border-rule bg-surface p-4">
              <div>
                <p className="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-ink-muted">Most edited subject</p>
                {topEdited ? (
                  <>
                    <p className="mt-2 font-display text-3xl font-bold leading-none tabular">
                      {fmt(topEdited.versions)} <span className="text-base font-normal text-ink-muted">versions</span>
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                      <strong className="font-medium text-ink">{topEdited.stem}</strong> at {topEdited.parkName}
                      {topEdited.alerts > 1 ? ` (across ${topEdited.alerts} alerts)` : ''}.
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-ink-muted">Track word-by-word diffs across every revised park bulletin.</p>
                )}
              </div>
              <Link
                href={topEdited ? alertPath(topEdited.parkCode, topEdited.top.npsAlertId) : '/numbers#edited'}
                className="mt-4 inline-block text-sm font-semibold no-underline hover:underline"
              >
                Read version diffs →
              </Link>
            </article>

            <article className="flex flex-col justify-between border border-rule bg-surface p-4">
              <div>
                <p className="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-ink-muted">Historical date lookup</p>
                <p className="mt-2 font-display text-xl font-bold leading-snug">
                  Check what was closed on any past day
                </p>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  Reconstruct the exact alert wording in effect for any park on a holiday weekend or date range.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
                {featuredPark && (
                  <Link
                    href={`${parkPath(featuredPark.code)}/on/${lookupDate}`}
                    className="no-underline hover:underline"
                  >
                    Try {featuredPark.name.split(' ')[0]} →
                  </Link>
                )}
                <Link href="/search" className="text-ink-muted no-underline hover:text-ink hover:underline">
                  Search archive →
                </Link>
              </div>
            </article>
          </div>
        </section>
      </main>
    </>
  )
}

/** Changes first seen within the last `ms` milliseconds. */
function changesSince<T extends { row: { fetched_at: string } }>(changes: T[], ms: number): T[] {
  const since = Date.now() - ms
  return changes.filter((c) => new Date(c.row.fetched_at).getTime() >= since)
}
