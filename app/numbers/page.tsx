import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import WeeklyBars from '@/app/components/WeeklyBars'
import ParkMap, { type MapPoint } from '@/app/components/ParkMap'
import { getInsights } from '@/lib/insights-data'
import { alertPath, parkPath } from '@/lib/paths'
import { categoryStyle } from '@/lib/categories'
import { formatDayKey } from '@/lib/time'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const title = 'Numbers'
const description =
  'National Park Service alerts by week and month: hazards mentioned, how often alerts are edited, and where alerts are posted now.'

export const metadata: Metadata = {
  title: 'National Park alerts in numbers',
  description,
  alternates: { canonical: '/numbers' },
  openGraph: { title: 'National Park alerts in numbers', description, url: '/numbers', type: 'website' },
}

function nowIso() {
  return new Date().toISOString()
}

const fmt = (n: number) => n.toLocaleString('en-US')

function monthShort(m: string) {
  return new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

export default async function NumbersPage() {
  const now = nowIso()
  const { map, weekly, hazards, histogram, edited, busiest, stale, totalAlerts } = await getInsights(now)
  const mapParks = map ?? []
  const points: MapPoint[] = mapParks.flatMap((p) => (p.xy ? [[p.code, p.name, p.xy[0], p.xy[1], p.postedNow, p.worst] as MapPoint] : []))
  const offMapGeo = mapParks.filter((p) => !p.xy && !p.systemWide)
  const systemWide = mapParks.filter((p) => p.systemWide)
  const postedParks = mapParks.length
  const once = histogram[0]?.alerts ?? 0
  const over20 = histogram.filter((b) => b.min > 20).reduce((n, b) => n + b.alerts, 0)
  const histMax = Math.max(1, ...histogram.map((b) => b.alerts))
  const thisMonth = now.slice(0, 7)
  const dayOfMonth = Number(now.slice(8, 10))
  const staleShare = stale.postedNow > 0 ? Math.round((stale.unchanged180 / stale.postedNow) * 100) : 0

  return (
    <>
      <TitleBand title={title} size="sm">
        <p>System-wide trends, seasonal hazards, and where alerts are posted right now.</p>
      </TitleBand>
      <main id="main" className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
        <div className="grid gap-px border border-rule bg-rule sm:grid-cols-3">
          <div className="bg-surface px-5 py-4">
            <p className="font-display text-3xl font-bold tabular">{fmt(stale.postedNow)}</p>
            <p className="mt-1 text-sm text-ink-muted">Alerts posted across {fmt(postedParks)} parks right now</p>
          </div>
          <div className="bg-surface px-5 py-4">
            <p className="font-display text-3xl font-bold tabular">{fmt(stale.beforeRecord)}</p>
            <p className="mt-1 text-sm text-ink-muted">Already up before {formatDayKey('2026-01-02')}</p>
          </div>
          <div className="bg-surface px-5 py-4">
            <p className="font-display text-3xl font-bold tabular">
              {fmt(stale.unchanged180)} <span className="text-lg font-normal text-ink-muted">({staleShare}%)</span>
            </p>
            <p className="mt-1 text-sm text-ink-muted">Unchanged for 180+ days</p>
          </div>
        </div>

        <Section id="hazards" heading="Hazards by month" csv="hazards-by-month">
          <p className="mb-3 text-sm text-ink-muted">
            New alerts each month whose wording mentions the hazard (excluding place names like Hurricane Ridge or Bear Lake).
            Shading is relative to each row&rsquo;s busiest month.
            {thisMonth === hazards.months[hazards.months.length - 1] && ` ${monthShort(thisMonth)} runs to day ${dayOfMonth}.`}
          </p>
          <div className="overflow-x-auto border border-rule bg-surface py-3 sm:py-4">
            <table className="w-full min-w-[640px] border-collapse text-sm tabular">
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-10 bg-surface py-1.5 pl-3 pr-3 text-left font-normal text-ink-muted shadow-[1px_0_0_var(--rule)] sm:pl-4 sm:shadow-none"
                  >
                    <span className="sr-only">Hazard</span>
                  </th>
                  {hazards.months.map((m) => (
                    <th key={m} scope="col" className="w-[7%] py-1.5 text-center font-normal text-ink-muted">
                      {monthShort(m)}
                    </th>
                  ))}
                  <th scope="col" className="py-1.5 pl-3 pr-3 text-right font-normal text-ink-muted sm:pr-4">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {hazards.rows.map((row) => {
                  const rowMax = Math.max(1, ...row.counts)
                  return (
                    <tr key={row.label} className="group">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 whitespace-nowrap bg-surface py-1 pl-3 pr-3 text-left font-medium shadow-[1px_0_0_var(--rule)] sm:pl-4 sm:shadow-none"
                      >
                        <Link href={`/search?q=${encodeURIComponent(row.search)}`} className="no-underline hover:underline">
                          {row.label}
                        </Link>
                      </th>
                      {row.counts.map((v, i) => {
                        const share = v / rowMax
                        return (
                          <td
                            key={hazards.months[i]}
                            title={`${row.label}, ${monthShort(hazards.months[i])}: ${v} of ${hazards.totals[i]} new alerts`}
                            className="border border-surface py-1 text-center"
                            style={{
                              background: v ? `color-mix(in oklab, var(--band) ${Math.round(14 + share * 82)}%, var(--surface))` : undefined,
                              color: share > 0.45 ? 'var(--band-ink)' : v ? 'var(--ink)' : 'var(--ink-muted)',
                            }}
                          >
                            {v || ''}
                          </td>
                        )
                      })}
                      <td className="py-1 pl-3 pr-3 text-right text-ink-muted sm:pr-4">{fmt(row.total)}</td>
                    </tr>
                  )
                })}
                <tr className="border-t border-rule text-ink-muted">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-surface py-1.5 pl-3 pr-3 text-left font-normal shadow-[1px_0_0_var(--rule)] sm:pl-4 sm:shadow-none"
                  >
                    All new alerts
                  </th>
                  {hazards.totals.map((v, i) => (
                    <td key={hazards.months[i]} className="py-1.5 text-center">
                      {v}
                    </td>
                  ))}
                  <td className="py-1.5 pl-3 pr-3 text-right font-medium text-ink sm:pr-4">{fmt(hazards.totals.reduce((a, b) => a + b, 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Section>

        <Section id="weekly" heading="New alerts and edits per week" csv="alerts-by-week">
          <p className="mb-4 text-sm text-ink-muted">
            New alerts are dated by the NPS date of their first recorded version. Edits are dated when captured; while the
            collector ran only a few times a day, several edits between runs count as one.{' '}
            <Link href="/data#coverage">Collector runs per day</Link>.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <figure className="border border-rule bg-surface p-4">
              <figcaption className="mb-2 flex justify-between text-sm">
                <span className="font-semibold">New alerts</span>
                <span className="tabular text-ink-muted">{fmt(weekly.posted.reduce((a, b) => a + b, 0))} total</span>
              </figcaption>
              <WeeklyBars weeks={weekly.weeks} counts={weekly.posted} color="var(--band)" label="New alerts" max={Math.max(1, ...weekly.posted)} />
            </figure>
            <figure className="border border-rule bg-surface p-4">
              <figcaption className="mb-2 flex justify-between text-sm">
                <span className="font-semibold">Edits</span>
                <span className="tabular text-ink-muted">{fmt(weekly.edits.reduce((a, b) => a + b, 0))} total</span>
              </figcaption>
              <WeeklyBars
                weeks={weekly.weeks}
                counts={weekly.edits}
                color="var(--ink-muted)"
                label="Edits"
                unit="edits"
                max={Math.max(1, ...weekly.edits)}
              />
            </figure>
          </div>
        </Section>

        <Section id="versions" heading="How often alerts change" csv="versions-per-alert">
          <p className="mb-3 max-w-3xl">
            {Math.round((once / Math.max(1, totalAlerts)) * 100)}% of the {fmt(totalAlerts)} alerts recorded were never edited.{' '}
            {fmt(over20)} have more than 20 versions.
          </p>
          <div className="max-w-2xl border border-rule bg-surface p-4">
            <table className="w-full text-sm tabular">
              <thead className="sr-only">
                <tr>
                  <th scope="col">Versions</th>
                  <th scope="col">Alerts</th>
                </tr>
              </thead>
              <tbody>
                {histogram.map((b) => (
                  <tr key={b.label}>
                    <th scope="row" className="w-16 py-1 pr-3 text-right font-normal text-ink-muted">
                      {b.label}
                    </th>
                    <td className="py-1">
                      <div className="flex items-center gap-2.5">
                        <div className="h-3.5 bg-band" style={{ width: `${(b.alerts / histMax) * 85}%`, minWidth: b.alerts ? 3 : 0 }} />
                        <span className="font-medium">{fmt(b.alerts)}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-ink-muted">Versions per alert, left; number of alerts, right.</p>
          </div>
        </Section>

        <div className="mt-14 grid gap-10 lg:grid-cols-2">
          <Section id="edited" heading="Most edited" csv="most-edited" flush>
            <p className="mb-3 text-sm text-ink-muted">Alerts grouped by park and the start of the title, since NPS often re-posts a status board as a new alert.</p>
            <ol className="border border-rule bg-surface text-sm">
              {edited.map((g) => (
                <li key={g.parkCode + g.stem} className="border-b border-rule/80 px-4 py-2.5 last:border-b-0 hover:bg-paper-raised/50 transition-colors">
                  <Link href={alertPath(g.parkCode, g.top.npsAlertId)} className="font-semibold no-underline hover:underline">
                    {g.stem}
                  </Link>
                  <p className="mt-0.5 tabular text-ink-muted">
                    {g.parkName} · {fmt(g.versions)} versions{g.alerts > 1 ? ` across ${g.alerts} alerts` : ''}
                  </p>
                </li>
              ))}
            </ol>
          </Section>

          <Section id="parks" heading="Most alerts" csv="parks" flush>
            <div className="border border-rule bg-surface">
              <table className="w-full text-left text-sm tabular">
                <thead>
                  <tr className="border-b border-rule bg-paper-raised/60 text-xs uppercase tracking-[0.05em] text-ink-muted">
                    <th scope="col" className="px-4 py-2.5 font-semibold">Park</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">Alerts</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">Ver/alert</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">Now</th>
                  </tr>
                </thead>
                <tbody>
                  {busiest.map((p) => (
                    <tr key={p.code} className="border-b border-rule/80 last:border-b-0 hover:bg-paper-raised/50 transition-colors">
                      <td className="px-4 py-2">
                        <Link href={parkPath(p.code)} className="font-medium no-underline hover:underline">
                          {p.name}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-right font-medium">{fmt(p.alerts)}</td>
                      <td className="px-3 py-2 text-right text-ink-muted">{(p.versions / p.alerts).toFixed(1)}</td>
                      <td className="px-4 py-2 text-right">{p.current}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </div>

        {map && (
          <Section id="map" heading="Posted now, by park" csv="posted-now-by-park">
            <p className="mb-3 text-sm text-ink-muted tabular">
              {fmt(stale.postedNow)} alerts at {fmt(postedParks)} parks.
              {offMapGeo.length > 0 && ` ${offMapGeo.length} territories and outlying units are listed below the map.`}
            </p>
            <div className="border border-rule bg-surface p-4 sm:p-5">
              <ParkMap points={points} />
              {(offMapGeo.length > 0 || systemWide.length > 0) && (
                <div className="mt-4 space-y-1.5 border-t border-rule pt-3 text-sm">
                  {offMapGeo.length > 0 && (
                    <p>
                      <span className="font-medium text-ink-muted">Territories &amp; outlying units: </span>
                      {offMapGeo.map((p, i) => (
                        <span key={p.code}>
                          {i > 0 && ', '}
                          <Link href={parkPath(p.code)} className="no-underline hover:underline">
                            {p.name}
                          </Link>{' '}
                          <span className="text-ink-muted tabular">
                            ({p.postedNow} {categoryStyle(nameOf(p.worst)).glyph})
                          </span>
                        </span>
                      ))}
                    </p>
                  )}
                  {systemWide.length > 0 && (
                    <p>
                      <span className="font-medium text-ink-muted">System-wide: </span>
                      {systemWide.map((p, i) => (
                        <span key={p.code}>
                          {i > 0 && ', '}
                          <Link href={parkPath(p.code)} className="no-underline hover:underline">
                            {p.name}
                          </Link>{' '}
                          <span className="text-ink-muted tabular">
                            ({p.postedNow} {categoryStyle(nameOf(p.worst)).glyph})
                          </span>
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              )}
            </div>
          </Section>
        )}
      </main>
    </>
  )
}

function nameOf(k: string) {
  return { closure: 'Park Closure', danger: 'Danger', caution: 'Caution', info: 'Information' }[k] ?? null
}

function Section({
  id,
  heading,
  csv,
  flush,
  children,
}: {
  id: string
  heading: string
  csv: string
  flush?: boolean
  children: React.ReactNode
}) {
  return (
    <section aria-labelledby={`${id}-heading`} className={flush ? '' : 'mt-14'}>
      <div className="mb-3 flex items-baseline justify-between gap-4 border-b-2 border-rule-strong pb-2">
        <h2 id={`${id}-heading`} className="text-2xl font-bold">
          {heading}
        </h2>
        <a href={`/numbers/data/${csv}.csv`} className="shrink-0 text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted no-underline hover:text-ink hover:underline">
          CSV ↓
        </a>
      </div>
      {children}
    </section>
  )
}
