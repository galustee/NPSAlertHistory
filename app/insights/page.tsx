import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import CategoryBadge from '@/app/components/CategoryBadge'
import WeeklyBars from '@/app/components/WeeklyBars'
import ParkMap, { type MapPoint } from '@/app/components/ParkMap'
import { getInsights } from '@/lib/insights-data'
import { CATEGORY_NAMES } from '@/lib/filters'
import { alertPath, parkPath } from '@/lib/paths'
import { formatDayKey, formatInstantDay } from '@/lib/time'
import type { AlertSummary } from '@/lib/queries'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const title = 'National Park alerts in numbers'
const description = 'New alerts per week by category, the longest-posted and most-edited alerts, and the busiest parks.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/insights' },
  openGraph: { title, description, url: '/insights', type: 'website' },
}

function nowIso() {
  return new Date().toISOString()
}

const KEYS = ['closure', 'danger', 'caution', 'info'] as const

export default async function InsightsPage() {
  const { map, weekly, longest, edited, busiest } = await getInsights(nowIso())
  const points: MapPoint[] = (map?.parks ?? []).flatMap((p) => (p.xy ? [[p.code, p.name, p.xy[0], p.xy[1], p.postedNow, p.newByMonth] as MapPoint] : []))
  const offMap = (map?.parks ?? []).filter((p) => !p.xy && p.postedNow > 0)
  const max = Math.max(1, ...KEYS.flatMap((k) => weekly.counts[k]))

  return (
    <>
      <TitleBand title="Insights" />
      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <section aria-labelledby="weekly-heading">
          <Heading id="weekly-heading" csv="new-alerts-by-week">
            New alerts per week
          </Heading>
          <p className="mb-4 text-sm text-ink-muted">
            Same scale in every panel. Starts the week of {formatDayKey(weekly.weeks[0] ?? '2026-01-05')}; alerts already
            posted on January 3 are left out.
          </p>
          <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
            {KEYS.map((k) => (
              <figure key={k}>
                <figcaption className="mb-1 flex items-center justify-between text-sm">
                  <CategoryBadge category={CATEGORY_NAMES[k]} />
                  <span className="text-ink-muted tabular">{weekly.counts[k].reduce((a, b) => a + b, 0).toLocaleString('en-US')} total</span>
                </figcaption>
                <WeeklyBars weeks={weekly.weeks} counts={weekly.counts[k]} color={`var(--cat-${k})`} label={CATEGORY_NAMES[k]} max={max} />
              </figure>
            ))}
          </div>
          <details className="mt-4 text-sm">
            <summary className="font-semibold">Table</summary>
            <div className="mt-2 max-h-96 overflow-auto">
              <table className="w-full text-left tabular">
                <thead>
                  <tr className="border-b-2 border-rule-strong text-xs uppercase tracking-wide text-ink-muted">
                    <th scope="col" className="py-1 pr-4">Week of</th>
                    {KEYS.map((k) => (
                      <th key={k} scope="col" className="py-1 pr-4 text-right">
                        {CATEGORY_NAMES[k]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {weekly.weeks.map((w, i) => (
                    <tr key={w} className="border-b border-rule">
                      <th scope="row" className="py-1 pr-4 font-normal">{w}</th>
                      {KEYS.map((k) => (
                        <td key={k} className="py-1 pr-4 text-right">
                          {weekly.counts[k][i]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>

        {map && (
          <section aria-labelledby="map-heading" className="mt-14">
            <div className="mb-3 border-b-2 border-rule-strong pb-2">
              <h2 id="map-heading" className="text-2xl font-bold">
                By park
              </h2>
            </div>
            <ParkMap points={points} months={map.months} />
            {offMap.length > 0 && (
              <p className="mt-4 text-sm text-ink-muted">
                Not on the map:{' '}
                {offMap.map((p, i) => (
                  <span key={p.code}>
                    {i > 0 && ', '}
                    <Link href={parkPath(p.code)}>{p.name}</Link> ({p.postedNow} posted now)
                  </span>
                ))}
                .
              </p>
            )}
          </section>
        )}

        <div className="mt-14 grid gap-12 lg:grid-cols-2">
          <section aria-labelledby="longest-heading">
            <Heading id="longest-heading" csv="longest-posted">
              Posted longest
            </Heading>
            <AlertList items={longest} detail={(a) => `since ${formatInstantDay(a.firstSeenAt)}`} />
            <p className="mt-2 text-xs text-ink-muted">Alerts first seen January 3 were already posted when the record began.</p>
          </section>
          <section aria-labelledby="edited-heading">
            <Heading id="edited-heading" csv="most-edited">
              Most edited
            </Heading>
            <AlertList items={edited} detail={(a) => `${a.versionCount} versions`} />
          </section>
        </div>

        <section aria-labelledby="busiest-heading" className="mt-14">
          <Heading id="busiest-heading" csv="busiest-parks">
            Busiest parks
          </Heading>
          <table className="w-full text-left text-sm tabular">
            <thead>
              <tr className="border-b-2 border-rule-strong text-xs uppercase tracking-wide text-ink-muted">
                <th scope="col" className="py-2 pr-4">Park</th>
                <th scope="col" className="py-2 pr-4 text-right">Versions</th>
                <th scope="col" className="py-2 pr-4 text-right">Alerts</th>
                <th scope="col" className="py-2 text-right">Posted now</th>
              </tr>
            </thead>
            <tbody>
              {busiest.map((p) => (
                <tr key={p.code} className="border-b border-rule">
                  <td className="py-2 pr-4">
                    <Link href={parkPath(p.code)}>{p.name}</Link>
                  </td>
                  <td className="py-2 pr-4 text-right">{p.versions.toLocaleString('en-US')}</td>
                  <td className="py-2 pr-4 text-right">{p.alerts.toLocaleString('en-US')}</td>
                  <td className="py-2 text-right">{p.current}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
    </>
  )
}

function Heading({ id, csv, children }: { id: string; csv: string; children: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-4 border-b-2 border-rule-strong pb-2">
      <h2 id={id} className="text-2xl font-bold">
        {children}
      </h2>
      <a href={`/insights/data/${csv}.csv`} className="shrink-0 text-sm">
        CSV
      </a>
    </div>
  )
}

function AlertList({ items, detail }: { items: AlertSummary[]; detail: (a: AlertSummary) => string }) {
  return (
    <ol className="text-sm">
      {items.map((a) => (
        <li key={a.parkCode + a.npsAlertId} className="border-b border-rule py-2.5">
          <Link href={alertPath(a.parkCode, a.npsAlertId)} className="font-semibold">
            {a.title}
          </Link>
          <p className="mt-0.5 text-ink-muted tabular">
            {a.parkName} · {detail(a)}
          </p>
        </li>
      ))}
    </ol>
  )
}
