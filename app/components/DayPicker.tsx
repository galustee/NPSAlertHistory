'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'

function shift(day: string, by: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + by)
  return d.toISOString().slice(0, 10)
}

/** Step a day back or forward, or go straight to a date. */
export default function DayPicker({ day, first, last }: { day: string; first: string; last: string }) {
  const router = useRouter()
  return (
    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2 text-[0.9375rem]">
      {day > first && (
        <Link href={`/?day=${shift(day, -1)}`} scroll={false}>
          Day before
        </Link>
      )}
      {day < last && (
        <Link href={`/?day=${shift(day, 1)}`} scroll={false}>
          Day after
        </Link>
      )}
      <input
        key={day}
        type="date"
        aria-label="Go to a date"
        defaultValue={day}
        min={first}
        max={last}
        className="border-b border-black bg-transparent py-0.5"
        onChange={(e) => {
          const v = e.target.value
          if (v >= first && v <= last) router.push(`/?day=${v}`, { scroll: false })
        }}
      />
    </div>
  )
}
