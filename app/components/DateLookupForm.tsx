import Link from '@/app/components/Link'
import { RECORD_START_DAY } from '@/lib/timeline'

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function lastMondayOfMay(year: number): string {
  const d = new Date(Date.UTC(year, 4, 31))
  d.setUTCDate(31 - ((d.getUTCDay() + 6) % 7))
  return isoDay(d)
}

function firstMondayOfSep(year: number): string {
  const d = new Date(Date.UTC(year, 8, 1))
  d.setUTCDate(1 + ((8 - d.getUTCDay()) % 7))
  return isoDay(d)
}

function buildPresets(): { label: string; day: string }[] {
  const now = new Date()
  const today = isoDay(now)
  const year = now.getUTCFullYear()

  const ago30 = new Date(now.getTime() - 30 * 86_400_000)
  const mostRecent = (fn: (y: number) => string) => {
    const thisYear = fn(year)
    return thisYear <= today ? thisYear : fn(year - 1)
  }

  const raw: { label: string; day: string }[] = [
    { label: '30 days ago', day: isoDay(ago30) },
    { label: 'Memorial Day', day: mostRecent(lastMondayOfMay) },
    { label: 'July 4', day: mostRecent((y) => `${y}-07-04`) },
    { label: 'Labor Day', day: mostRecent(firstMondayOfSep) },
  ]

  const seen = new Set<string>()
  return raw.filter((p) => {
    if (p.day < RECORD_START_DAY || p.day > today || seen.has(p.day)) return false
    seen.add(p.day)
    return true
  })
}

/** A plain GET form; /parks/[code]/on turns it into a date URL. */
export default function DateLookupForm({ parkCode, from = '', to = '' }: { parkCode: string; from?: string; to?: string }) {
  const presets = buildPresets()
  const today = isoDay(new Date())

  return (
    <div>
      <form method="get" action={`/parks/${parkCode}/on`} className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          From
          <input type="date" name="from" required defaultValue={from} min={RECORD_START_DAY} max={today} className="field-control mt-1 !w-auto" />
        </label>
        <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          To <span className="font-normal normal-case tracking-normal text-ink-muted">(optional)</span>
          <input type="date" name="to" defaultValue={to} min={RECORD_START_DAY} max={today} className="field-control mt-1 !w-auto" />
        </label>
        <button type="submit" className="btn-primary">
          Look up
        </button>
      </form>
      {presets.length > 0 && (
        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
          <span className="font-mono text-[0.68rem] uppercase tracking-wide text-ink-muted">Jump to</span>
          {presets.map((p) => (
            <Link key={p.day} href={`/parks/${parkCode}/on/${p.day}`} className="text-ink-muted no-underline hover:text-ink hover:underline">
              {p.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
