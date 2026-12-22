import type { Metadata } from 'next'
import Link from 'next/link'
import CauseLegend from '@/app/components/CauseLegend'
import DayLog from '@/app/components/DayLog'
import DayPicker from '@/app/components/DayPicker'
import ParkCombobox from '@/app/components/ParkCombobox'
import TitleBand from '@/app/components/TitleBand'
import YearChart from '@/app/components/YearChart'
import { getDayLog, getSiteIndex } from '@/lib/queries'
import { dayKey, formatDayKey } from '@/lib/time'
import { isValidDay, RECORD_START_DAY } from '@/lib/timeline'
import { shiftDay, yearData } from '@/lib/year'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<{ day?: string | string[] }> }

function readDay(raw: string | string[] | undefined, today: string): string | null {
  const v = Array.isArray(raw) ? raw[0] : raw
  return v && isValidDay(v) && v >= RECORD_START_DAY && v <= today ? v : null
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const day = readDay((await searchParams).day, dayKey(new Date()))
  if (!day) return { alternates: { canonical: '/' } }
  const title = `Park alerts on ${formatDayKey(day).replace(/^\w+, /, '')}`
  return { title, alternates: { canonical: `/?day=${day}` }, openGraph: { title, url: `/?day=${day}` } }
}

/** Without a chosen day, the page opens on the newest days, enough of them to fill a screen. */
const ENOUGH_ALERTS = 12
const MOST_DAYS = 4

const fmt = (n: number) => n.toLocaleString('en-US')

export default async function Home({ searchParams }: Props) {
  const index = await getSiteIndex()
  const { parks, alerts } = index
  const today = dayKey(new Date())
  const chosen = readDay((await searchParams).day, today)
  const year = yearData(alerts, today)
  const totalOn = new Map(year.days.map((d, i) => [d, year.counts[i].reduce((a, b) => a + b, 0)]))

  const shown: string[] = []
  if (chosen) {
    shown.push(chosen)
  } else {
    let n = 0
    for (let d = today; d >= year.days[0] && n < ENOUGH_ALERTS && shown.length < MOST_DAYS; d = shiftDay(d, -1)) {
      const count = totalOn.get(d) ?? 0
      if (count === 0) continue
      shown.push(d)
      n += count
    }
  }
  const logs = await Promise.all(shown.map((d) => getDayLog(index, d)))
  const oldest = shown[shown.length - 1] ?? today

  return (
    <>
      <TitleBand
        title="Landlog"
        lines={['Alerts posted by the', 'National Park Service', 'since January 2, 2026']}
      />

      <main id="main" className="mx-auto max-w-[100rem] px-5 pb-6 pt-6 sm:px-8">
        <YearChart data={year} selected={shown} chosen={chosen}>
          <div className="flex flex-col gap-6 lg:flex-row lg:justify-between lg:gap-10">
            <p className="max-w-[27rem] text-balance text-xl leading-snug lg:text-2xl lg:leading-[1.25]">
              Each square is one alert, {fmt(year.total)} so far. Pick a day to read what the parks posted.
            </p>
            <div className="xl:pointer-events-auto lg:w-80 lg:shrink-0">
              <label htmlFor="home-park" className="sr-only">
                Find a park
              </label>
              <ParkCombobox
                id="home-park"
                name="park"
                parks={parks.map((p) => ({ code: p.code, name: p.name }))}
                placeholder="Find a park"
                navigateOnSelect
              />
              <CauseLegend className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1" />
            </div>
          </div>
        </YearChart>

        <div id="day" className="scroll-mt-4">
          {logs.map((log, i) => (
            <section key={log.day} aria-labelledby={`day-${log.day}`} className={i === 0 ? 'mt-8' : 'mt-10'}>
              <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3 border-t-[6px] border-black pt-3">
                <h2 id={`day-${log.day}`} className="text-3xl font-bold leading-none tracking-[-0.03em] sm:text-4xl">
                  {formatDayKey(log.day).replace(/, \d{4}$/, '')}
                </h2>
                {i === 0 && <DayPicker day={log.day} first={RECORD_START_DAY} last={today} />}
              </div>
              {log.posted.length + log.reworded.length + log.removed.length === 0 ? (
                <p>Landlog recorded no new or changed alerts on this day.</p>
              ) : (
                <DayLog log={log} />
              )}
            </section>
          ))}
        </div>

        {oldest > RECORD_START_DAY && (
          <p className="mt-6 border-t border-black pt-4 text-xl font-bold">
            <Link href={`/?day=${shiftDay(oldest, -1)}`}>
              {formatDayKey(shiftDay(oldest, -1)).replace(/, \d{4}$/, '')}
            </Link>
          </p>
        )}
      </main>
    </>
  )
}
