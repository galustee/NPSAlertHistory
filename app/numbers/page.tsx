import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import AlertAgeChart from '@/app/components/AlertAgeChart'
import HazardMatrix from '@/app/components/HazardMatrix'
import WeeklyActivityChart from '@/app/components/WeeklyActivityChart'
import VersionVolatilityChart from '@/app/components/VersionVolatilityChart'
import { getInsights } from '@/lib/insights-data'
import { alertPath, parkPath } from '@/lib/paths'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const title = 'Numbers'
const description =
  'National Park Service alert longevity, seasonal hazards, weekly activity, and edit frequency.'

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
  const { weekly, hazards, histogram, edited, busiest, stale, ageBuckets, totalAlerts } = await getInsights(now)
  const thisMonth = now.slice(0, 7)
  const dayOfMonth = Number(now.slice(8, 10))
  const partialMonthNote =
    thisMonth === hazards.months[hazards.months.length - 1]
      ? `${monthShort(thisMonth)} through day ${dayOfMonth}`
      : undefined

  return (
    <>
      <TitleBand title={title}>
        <p>Alert longevity, seasonal hazards, and edit frequency.</p>
      </TitleBand>
      <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
        <Section id="staleness" heading="Active alert age" meta={`${fmt(stale.postedNow)} active`} flush>
          <AlertAgeChart buckets={ageBuckets} totalActive={stale.postedNow} />
        </Section>

        <Section id="hazards" heading="Hazards by month">
          <HazardMatrix hazards={hazards} partialMonthNote={partialMonthNote} />
        </Section>

        <Section id="weekly" heading="Weekly activity">
          <WeeklyActivityChart weekly={weekly} />
        </Section>

        <Section id="versions" heading="Versions per alert" meta={`${fmt(totalAlerts)} alerts`}>
          <VersionVolatilityChart histogram={histogram} totalAlerts={totalAlerts} />
        </Section>

        <div className="mt-12 grid gap-10 lg:grid-cols-2">
          <Section id="edited" heading="Most edited" flush>
            <ol className="border border-rule bg-surface text-sm">
              {edited.map((g) => (
                <li key={g.parkCode + g.stem} className="border-b border-rule/80 px-4 py-2.5 transition-colors last:border-b-0 hover:bg-paper-raised/50">
                  <Link href={alertPath(g.parkCode, g.top.npsAlertId)} className="font-medium no-underline hover:underline">
                    {g.stem}
                  </Link>
                  <p className="mt-0.5 font-mono text-xs text-ink-muted tabular">
                    {g.parkName} · {fmt(g.versions)}v{g.alerts > 1 ? ` · ${g.alerts} alerts` : ''}
                  </p>
                </li>
              ))}
            </ol>
          </Section>

          <Section id="parks" heading="Most alerts" flush>
            <div className="border border-rule bg-surface">
              <table className="w-full text-left text-sm tabular">
                <thead>
                  <tr className="border-b border-rule bg-paper-raised/60 font-mono text-[0.7rem] uppercase tracking-[0.05em] text-ink-muted">
                    <th scope="col" className="px-4 py-2.5 font-medium">Park</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Alerts</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Ver/alert</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">Now</th>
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
                      <td className="px-3 py-2 text-right font-mono text-xs font-medium">{fmt(p.alerts)}</td>
                      <td className="px-3 py-2 text-right font-mono text-xs text-ink-muted">{(p.versions / p.alerts).toFixed(1)}</td>
                      <td className="px-4 py-2 text-right font-mono text-xs">{p.current}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </div>
      </main>
    </>
  )
}

function Section({
  id,
  heading,
  meta,
  flush,
  children,
}: {
  id: string
  heading: string
  meta?: string
  flush?: boolean
  children: React.ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={`scroll-mt-6 ${flush ? '' : 'mt-12'}`}>
      <div className="mb-3 flex items-baseline justify-between gap-4 border-b border-rule-strong pb-2">
        <h2 id={`${id}-heading`} className="text-lg font-semibold">
          {heading}
        </h2>
        {meta && <span className="shrink-0 font-mono text-xs text-ink-muted tabular">{meta}</span>}
      </div>
      {children}
    </section>
  )
}
