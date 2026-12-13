import type { Lane } from '@/lib/version-lanes'
import { formatInstant } from '@/lib/time'

/**
 * Every recorded version on a time axis, one lane per title. Position is the
 * capture time; each tick links to that version below.
 */
export default function VersionStrip({ lanes, start, end }: { lanes: Lane[]; start: string; end: string }) {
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

  return (
    <figure className="mb-8">
      <figcaption className="mb-2 text-sm text-ink-muted">Each mark is a version, placed by when it was captured, in a row for its title.</figcaption>
      <div className="space-y-2" aria-hidden="true">
        {lanes.map((lane) => (
          <div key={lane.label}>
            <div className="truncate text-sm" title={lane.titles.join('\n')}>
              {lane.label} <span className="text-ink-muted tabular">({lane.ticks.length})</span>
            </div>
            <div className="relative h-5 border-b border-rule">
              {lane.ticks.map((t) => (
                <a
                  key={t.n}
                  href={`#v${t.n}`}
                  tabIndex={-1}
                  title={`Version ${t.n}, ${formatInstant(t.at)}`}
                  className="group absolute bottom-0 flex h-5 w-2 -translate-x-1/2 justify-center"
                  style={{ left: pct(t.at) }}
                >
                  <span className="block h-4 w-0.5 bg-ink group-hover:h-5 group-hover:w-1" />
                </a>
              ))}
            </div>
          </div>
        ))}
        <div className="relative h-5 text-xs text-ink-muted">
          {months.map((mo, i) =>
            i % every === 0 ? (
              <span key={mo.at} className="absolute top-1 -translate-x-1/2" style={{ left: pct(mo.at) }}>
                {mo.label}
              </span>
            ) : null
          )}
        </div>
      </div>
    </figure>
  )
}
