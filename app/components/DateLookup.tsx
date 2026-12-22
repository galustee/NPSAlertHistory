'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import ParkCombobox, { type ParkOption } from '@/app/components/ParkCombobox'
import { datePresets } from '@/lib/date-presets'
import { RECORD_START_DAY } from '@/lib/timeline'

/** Pick a park and a day to see what was posted there. */
export default function DateLookup({ parks, today, defaultCode }: { parks: ParkOption[]; today: string; defaultCode: string }) {
  const router = useRouter()
  const presets = datePresets(today)
  const [code, setCode] = useState(defaultCode)
  const [day, setDay] = useState(presets[0]?.day ?? today)

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (code && day) router.push(`/parks/${code}/on/${day}`)
        }}
        className="grid gap-3 sm:grid-cols-[1.6fr_1fr_auto] sm:items-end"
      >
        <div className="text-sm text-ink-muted">
          <label htmlFor="lookup-park">Park</label>
          <div className="mt-1 text-ink">
            <ParkCombobox
              id="lookup-park"
              name="lookupPark"
              parks={parks}
              defaultValue={parks.find((p) => p.code === defaultCode)?.name ?? ''}
              placeholder="Choose a park"
              onSelectPark={(p) => setCode(p.code)}
            />
          </div>
        </div>
        <label className="text-sm text-ink-muted">
          Date
          <input
            type="date"
            value={day}
            min={RECORD_START_DAY}
            max={today}
            required
            onChange={(e) => setDay(e.target.value)}
            className="field-control mt-1"
          />
        </label>
        <button type="submit" className="btn-primary">
          Look up
        </button>
      </form>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {presets.map((p) => (
          <Link key={p.day} href={`/parks/${code}/on/${p.day}`} className="text-ink-muted hover:text-ink">
            {p.label}
          </Link>
        ))}
      </p>
    </div>
  )
}
