import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import AlertAgeChart from '@/app/components/AlertAgeChart'
import HazardMatrix from '@/app/components/HazardMatrix'
import WeeklyActivityChart from '@/app/components/WeeklyActivityChart'
import VersionVolatilityChart from '@/app/components/VersionVolatilityChart'
import ParkMap, { type MapParkItem } from '@/app/components/ParkMap'
import { getInsights } from '@/lib/insights-data'
import { alertPath, parkPath } from '@/lib/paths'
import { formatDayKey } from '@/lib/time'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const title = 'Numbers'
const description =
  'National Park Service alerts by week and month: hazards mentioned, alert staleness, how often alerts are edited, and where alerts are posted now.'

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
  const { map, weekly, hazards, histogram, edited, busiest, stale, ageBuckets, totalAlerts } = await getInsights(now)
  const mapParks: MapParkItem[] = (map ?? []).map((p) => ({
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
  const postedParks = mapParks.length
  const once = histogram[0]?.alerts ?? 0
  const over20 = histogram.filter((b) => b.min > 20).reduce((n, b) => n + b.alerts, 0)
  const thisMonth = now.slice(0, 7)
  const dayOfMonth = Number(now.slice(8, 10))
  const staleShare = stale.postedNow > 0 ? Math.round((stale.unchanged180 / stale.postedNow) * 100) : 0
  const partialMonthNote =
    thisMonth === hazards.months[hazards.months.length - 1]
      ? `${monthShort(thisMonth)} runs to day ${dayOfMonth}.`
      : undefined

  return (
    <>
      <TitleBand title={title} size="sm">
        <p>System-wide trends, alert longevity, seasonal hazards, and where alerts are posted right now.</p>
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

        <Section id="staleness" heading="How long active alerts stay untouched">
          <p className="mb-3 max-w-3xl text-sm text-ink-muted">
            Every currently posted alert grouped by days since its last recorded edit. Click any age cohort to inspect the oldest untouched alerts still sitting on NPS.gov.
          </p>
          <AlertAgeChart buckets={ageBuckets} totalActive={stale.postedNow} />
        </Section>

        <Section id="hazards" heading="Hazards by month" csv="hazards-by-month">
          <HazardMatrix hazards={hazards} partialMonthNote={partialMonthNote} />
        </Section>

        <Section id="weekly" heading="New alerts and edits per week" csv="alerts-by-week">
          <p className="mb-3 text-sm text-ink-muted">
            New alerts are dated by the NPS date of their first recorded version. Edits are dated when captured; while the
            collector ran only a few times a day, several edits between runs count as one.{' '}
            <Link href="/data#coverage">Collector runs per day</Link>.
          </p>
          <WeeklyActivityChart weekly={weekly} />
        </Section>

        <Section id="versions" heading="How often alerts change" csv="versions-per-alert">
          <p className="mb-3 max-w-3xl text-sm text-ink-muted">
            {Math.round((once / Math.max(1, totalAlerts)) * 100)}% of the {fmt(totalAlerts)} alerts recorded were never edited.{' '}
            {fmt(over20)} have more than 20 versions.
          </p>
          <VersionVolatilityChart histogram={histogram} totalAlerts={totalAlerts} />
        </Section>

        <div className="mt-14 grid gap-10 lg:grid-cols-2">
          <Section id="edited" heading="Most edited" csv="most-edited" flush>
            <p className="mb-3 text-sm text-ink-muted">Alerts grouped by park and the start of the title, since NPS often re-posts a status board as a new alert.</p>
            <ol className="border border-rule bg-surface text-sm">
              {edited.map((g) => (
                <li key={g.parkCode + g.stem} className="border-b border-rule/80 px-4 py-2.5 transition-colors last:border-b-0 hover:bg-paper-raised/50">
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
                    <tr key={p.code} className="border-b border-rule/80 transition-colors last:border-b-0 hover:bg-paper-raised/50">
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
              {fmt(stale.postedNow)} alerts across {fmt(postedParks)} parks. Filter by category, zoom into the Mid-Atlantic corridor, or click any park to inspect its active alerts.
            </p>
            <div className="border border-rule bg-surface p-4 sm:p-5">
              <ParkMap parks={mapParks} />
            </div>
          </Section>
        )}
      </main>
    </>
  )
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
  csv?: string
  flush?: boolean
  children: React.ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={`scroll-mt-6 ${flush ? '' : 'mt-14'}`}>
      <div className="mb-3 flex items-baseline justify-between gap-4 border-b-2 border-rule-strong pb-2">
        <h2 id={`${id}-heading`} className="text-2xl font-bold">
          {heading}
        </h2>
        {csv && (
          <a href={`/numbers/data/${csv}.csv`} className="shrink-0 text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted no-underline hover:text-ink hover:underline">
            CSV ↓
          </a>
        )}
      </div>
      {children}
    </section>
  )
}
