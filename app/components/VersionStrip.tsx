import type { Lane } from '@/lib/version-lanes'
import { formatInstant, formatInstantDay } from '@/lib/time'

/**
 * Every recorded version on a time axis, one lane per title. Position is the
 * capture time; each tick links to that version below.
 */
export default function VersionStrip({
  lanes,
  start,
  end,
  activeVersion = null,
  onSelectVersion,
}: {
  lanes: Lane[]
  start: string
  end: string
  activeVersion?: number | null
  onSelectVersion?: (n: number) => void
}) {
  const t0 = Date.parse(start)
  const t1 = Date.parse(end)
  const pct = (at: string) => `${(((Date.parse(at) - t0) / Math.max(1, t1 - t0)) * 100).toFixed(2)}%`
  const months: { at: string; label: string }[] = []
  const m = new Date(t0)
  m.setUTCDate(1)
  m.setUTCHours(12)
  if (m.getTime() < t0) m.setUTCMonth(m.getUTCMonth() + 1)
  while (m.getTime() < t1) {
    months.push({ at: m.toISOString(), label: m.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) })
    m.setUTCMonth(m.getUTCMonth() + 1)
  }
  const every = months.length > 8 ? 2 : 1
  const span = Math.max(1, t1 - t0)
  // Month labels that would collide with the start or end date are dropped.
  const clear = (at: string) => {
    const f = (Date.parse(at) - t0) / span
    return f > 0.16 && f < 0.84
  }

  return (
    <figure className="mb-6 border border-rule bg-surface p-4">
      <figcaption className="mb-3 text-xs text-ink-muted">
        Each mark is a version, placed by when it was captured, in a row for its title. Click any mark to open that version.
      </figcaption>
      <div className="space-y-2.5" aria-hidden="true">
        {lanes.map((lane) => (
          <div key={lane.label}>
            <div className="truncate text-sm" title={lane.titles.join('\n')}>
              {lane.label} <span className="text-ink-muted tabular">({lane.ticks.length})</span>
            </div>
            <div className="relative h-5 border-b border-rule">
              {lane.ticks.map((t) => {
                const isActive = activeVersion === t.n
                return (
                  <a
                    key={t.n}
                    href={`#v${t.n}`}
                    tabIndex={-1}
                    onClick={
                      onSelectVersion
                        ? (e) => {
                            e.preventDefault()
                            onSelectVersion(t.n)
                          }
                        : undefined
                    }
                    title={`Version ${t.n}, ${formatInstant(t.at)}`}
                    className="group absolute bottom-0 flex h-5 w-2.5 -translate-x-1/2 items-end justify-center no-underline"
                    style={{ left: pct(t.at) }}
                  >
                    <span
                      className={`block transition-all ${
                        isActive
                          ? 'h-5 w-1 bg-band-accent'
                          : 'h-3.5 w-0.5 bg-band group-hover:h-5 group-hover:w-1 group-hover:bg-band-accent'
                      }`}
                    />
                  </a>
                )
              })}
            </div>
          </div>
        ))}
        <div className="relative h-5 text-xs text-ink-muted tabular">
          <span className="absolute left-0 top-1">{formatInstantDay(start)}</span>
          <span className="absolute right-0 top-1">{formatInstantDay(end)}</span>
          {months.map((mo, i) =>
            i % every === 0 && clear(mo.at) ? (
              <span key={mo.at} className="absolute top-1 hidden -translate-x-1/2 sm:inline" style={{ left: pct(mo.at) }}>
                {mo.label}
              </span>
            ) : null
          )}
        </div>
      </div>
    </figure>
  )
}
