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
  const offMap = mapParks.filter((p) => !p.xy)
  const postedParks = mapParks.length
  const once = histogram[0]?.alerts ?? 0
  const over20 = histogram.filter((b) => b.min > 20).reduce((n, b) => n + b.alerts, 0)
  const histMax = Math.max(1, ...histogram.map((b) => b.alerts))
  const thisMonth = now.slice(0, 7)
  const dayOfMonth = Number(now.slice(8, 10))

  return (
    <>
      <TitleBand title={title} size="sm" />
      <main id="main" className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
        <p className="max-w-3xl text-lg">
          {fmt(stale.postedNow)} alerts are posted now. {fmt(stale.beforeRecord)} of them were already up before the record
          began on {formatDayKey('2026-01-02')}, and {fmt(stale.unchanged180)} have not changed in the last 180 days.
        </p>

        <Section id="hazards" heading="Hazards by month" csv="hazards-by-month">
          <p className="mb-3 text-sm text-ink-muted">
            New alerts each month whose wording mentions the hazard. Shading is relative to each row&rsquo;s busiest month.
            {thisMonth === hazards.months[hazards.months.length - 1] && ` ${monthShort(thisMonth)} runs to day ${dayOfMonth}.`}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-sm tabular">
              <thead>
                <tr>
                  <th scope="col" className="py-1 pr-3 text-left font-normal text-ink-muted">
                    <span className="sr-only">Hazard</span>
                  </th>
                  {hazards.months.map((m) => (
                    <th key={m} scope="col" className="w-[7%] py-1 text-center font-normal text-ink-muted">
                      {monthShort(m)}
                    </th>
                  ))}
                  <th scope="col" className="py-1 pl-3 text-right font-normal text-ink-muted">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {hazards.rows.map((row) => {
                  const rowMax = Math.max(1, ...row.counts)
                  return (
                    <tr key={row.label}>
                      <th scope="row" className="whitespace-nowrap py-0.5 pr-3 text-left font-normal">
                        <Link href={`/search?q=${encodeURIComponent(row.search)}`}>{row.label}</Link>
                      </th>
                      {row.counts.map((v, i) => {
                        const share = v / rowMax
                        return (
                          <td
                            key={hazards.months[i]}
                            title={`${row.label}, ${monthShort(hazards.months[i])}: ${v} of ${hazards.totals[i]} new alerts`}
                            className="border border-paper py-1 text-center"
                            style={{
                              background: v ? `color-mix(in oklab, var(--ink) ${Math.round(12 + share * 78)}%, var(--paper))` : undefined,
                              color: share > 0.5 ? 'var(--paper)' : v ? 'var(--ink)' : 'var(--ink-muted)',
                            }}
                          >
                            {v || ''}
                          </td>
                        )
                      })}
                      <td className="py-0.5 pl-3 text-right text-ink-muted">{fmt(row.total)}</td>
                    </tr>
                  )
                })}
                <tr className="border-t border-rule text-ink-muted">
                  <th scope="row" className="py-1 pr-3 text-left font-normal">
                    All new alerts
                  </th>
                  {hazards.totals.map((v, i) => (
                    <td key={hazards.months[i]} className="py-1 text-center">
                      {v}
                    </td>
                  ))}
                  <td className="py-1 pl-3 text-right">{fmt(hazards.totals.reduce((a, b) => a + b, 0))}</td>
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
          <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
            <figure>
              <figcaption className="mb-1 flex justify-between text-sm">
                <span className="font-semibold">New alerts</span>
                <span className="tabular text-ink-muted">{fmt(weekly.posted.reduce((a, b) => a + b, 0))} total</span>
              </figcaption>
              <WeeklyBars weeks={weekly.weeks} counts={weekly.posted} color="var(--ink)" label="New alerts" max={Math.max(1, ...weekly.posted)} />
            </figure>
            <figure>
              <figcaption className="mb-1 flex justify-between text-sm">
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
          <table className="w-full max-w-xl text-sm tabular">
            <thead className="sr-only">
              <tr>
                <th scope="col">Versions</th>
                <th scope="col">Alerts</th>
              </tr>
            </thead>
            <tbody>
              {histogram.map((b) => (
                <tr key={b.label}>
                  <th scope="row" className="w-16 py-0.5 pr-3 text-right font-normal text-ink-muted">
                    {b.label}
                  </th>
                  <td className="py-0.5">
                    <div className="flex items-center gap-2">
                      <div className="h-3.5 rounded-r-sm bg-ink" style={{ width: `${(b.alerts / histMax) * 85}%`, minWidth: b.alerts ? 2 : 0 }} />
                      <span>{fmt(b.alerts)}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-xs text-ink-muted">Versions per alert, left; number of alerts, right.</p>
        </Section>

        <div className="mt-14 grid gap-12 lg:grid-cols-2">
          <Section id="edited" heading="Most edited" csv="most-edited" flush>
            <p className="mb-2 text-sm text-ink-muted">Alerts grouped by park and the start of the title, since NPS often re-posts a status board as a new alert.</p>
            <ol className="text-sm">
              {edited.map((g) => (
                <li key={g.parkCode + g.stem} className="border-b border-rule py-2">
                  <Link href={alertPath(g.parkCode, g.top.npsAlertId)} className="font-semibold">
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
            <table className="w-full text-left text-sm tabular">
              <thead>
                <tr className="border-b border-rule-strong text-ink-muted">
                  <th scope="col" className="py-1.5 pr-3 font-normal">Park</th>
                  <th scope="col" className="py-1.5 pr-3 text-right font-normal">Alerts</th>
                  <th scope="col" className="py-1.5 pr-3 text-right font-normal">Versions per alert</th>
                  <th scope="col" className="py-1.5 text-right font-normal">Posted now</th>
                </tr>
              </thead>
              <tbody>
                {busiest.map((p) => (
                  <tr key={p.code} className="border-b border-rule">
                    <td className="py-1.5 pr-3">
                      <Link href={parkPath(p.code)}>{p.name}</Link>
                    </td>
                    <td className="py-1.5 pr-3 text-right">{fmt(p.alerts)}</td>
                    <td className="py-1.5 pr-3 text-right">{(p.versions / p.alerts).toFixed(1)}</td>
                    <td className="py-1.5 text-right">{p.current}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        </div>

        {map && (
          <Section id="map" heading="Posted now, by park" csv="posted-now-by-park">
            <p className="mb-3 text-sm text-ink-muted tabular">
              {fmt(stale.postedNow)} alerts at {fmt(postedParks)} parks.
              {offMap.length > 0 && ` ${offMap.length} of those parks are outside the map and listed under it.`}
            </p>
            <ParkMap points={points} />
            {offMap.length > 0 && (
              <p className="mt-4 text-sm">
                <span className="text-ink-muted">Not on the map: </span>
                {offMap.map((p, i) => (
                  <span key={p.code}>
                    {i > 0 && ', '}
                    <Link href={parkPath(p.code)}>{p.name}</Link>{' '}
                    <span className="text-ink-muted">
                      ({p.postedNow} {categoryStyle(nameOf(p.worst)).glyph})
                    </span>
                  </span>
                ))}
              </p>
            )}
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
        <a href={`/numbers/data/${csv}.csv`} className="shrink-0 text-sm">
          Download CSV
        </a>
      </div>
      {children}
    </section>
  )
}
