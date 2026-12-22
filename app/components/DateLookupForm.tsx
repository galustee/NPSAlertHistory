import Link from 'next/link'
import { datePresets } from '@/lib/date-presets'
import { dayKey } from '@/lib/time'
import { RECORD_START_DAY } from '@/lib/timeline'

/** A plain GET form; /parks/[code]/on turns it into a date URL. */
export default function DateLookupForm({ parkCode, from = '', to = '' }: { parkCode: string; from?: string; to?: string }) {
  const today = dayKey(new Date())
  return (
    <div>
      <form method="get" action={`/parks/${parkCode}/on`} className="flex flex-wrap items-end gap-3">
        <label className="text-sm text-ink-muted">
          From
          <input type="date" name="from" required defaultValue={from} min={RECORD_START_DAY} max={today} className="field-control mt-1 !w-auto" />
        </label>
        <label className="text-sm text-ink-muted">
          To (optional)
          <input type="date" name="to" defaultValue={to} min={RECORD_START_DAY} max={today} className="field-control mt-1 !w-auto" />
        </label>
        <button type="submit" className="btn-primary">
          Look up
        </button>
      </form>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {datePresets(today).map((p) => (
          <Link key={p.day} href={`/parks/${parkCode}/on/${p.day}`} className="text-ink-muted hover:text-ink">
            {p.label}
          </Link>
        ))}
      </p>
    </div>
  )
}
