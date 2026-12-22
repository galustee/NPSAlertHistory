'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import AlertTimeline from '@/app/components/AlertTimeline'
import ParkCombobox from '@/app/components/ParkCombobox'
import { placeName } from '@/lib/park-names'
import { parkPath } from '@/lib/paths'
import type { TimelineAlert } from '@/lib/timeline-rows'

export interface HomeTimelinePark {
  code: string
  name: string
  activeCount: number
  totalCount: number
  alerts: TimelineAlert[]
}

const TABS = 6
const ROWS = 10

/** One national park's alerts on a timeline, with a way to switch parks. */
export default function HomeTimeline({ parks, now }: { parks: HomeTimelinePark[]; now: string }) {
  const [code, setCode] = useState(parks[0].code)
  const park = parks.find((p) => p.code === code) ?? parks[0]
  const tabs = useMemo(() => {
    const top = parks.slice(0, TABS)
    return top.some((p) => p.code === park.code) ? top : [...top.slice(0, TABS - 1), park]
  }, [parks, park])
  const options = useMemo(
    () => parks.map((p) => ({ code: p.code, name: p.name })).sort((a, b) => a.name.localeCompare(b.name)),
    [parks]
  )

  return (
    <section aria-labelledby="timeline-heading" className="mt-16">
      <h2 id="timeline-heading" className="text-lg font-semibold leading-tight">
        Alert history by park
      </h2>
      <p className="mt-1 text-sm text-ink-muted">NPS deletes an alert when it ends. Landlog keeps it.</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-rule-strong pt-3">
        <div role="group" aria-label="Park" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          {tabs.map((p) => (
            <button
              key={p.code}
              type="button"
              aria-pressed={p.code === park.code}
              onClick={() => setCode(p.code)}
              className={`cursor-pointer ${
                p.code === park.code
                  ? 'font-semibold text-ink underline decoration-band-accent decoration-2 underline-offset-[6px]'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {placeName(p.name)}
            </button>
          ))}
        </div>
        <div className="w-full sm:w-56">
          <label htmlFor="timeline-park" className="sr-only">
            Another national park
          </label>
          <ParkCombobox
            id="timeline-park"
            name="timelinePark"
            parks={options}
            placeholder="Another national park"
            clearOnSelect
            onSelectPark={(p) => setCode(p.code)}
            inputClassName="field-control !min-h-0 py-1.5 text-sm"
            menuClassName="right-0 w-full sm:w-80"
          />
        </div>
      </div>

      <div className="mt-5">
        <AlertTimeline key={park.code} alerts={park.alerts} parkCode={park.code} now={now} limit={ROWS} />
      </div>
      <p className="mt-2 text-sm">
        <Link href={`${parkPath(park.code)}#timeline`}>
          All {park.totalCount} alerts from {placeName(park.name)}
        </Link>
      </p>
    </section>
  )
}
