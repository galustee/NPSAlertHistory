import Link from '@/app/components/Link'
import type { ParkDossier } from '@/lib/analytics'

const fmt = (n: number) => n.toLocaleString('en-US')

const STACK_CATS = [
  { key: 'closure', label: 'Closure', color: 'var(--cat-closure)' },
  { key: 'danger', label: 'Danger', color: 'var(--cat-danger)' },
  { key: 'caution', label: 'Caution', color: 'var(--cat-caution)' },
  { key: 'info', label: 'Info', color: 'var(--cat-info)' },
] as const

function monthShort(ym: string) {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

function monthRangeQuery(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `from=${ym}-01&to=${ym}-${String(lastDay).padStart(2, '0')}`
}

/**
 * Compact frameless archive profile for an individual park page:
 * 12-month category-stacked seasonality bars + key metrics + topics.
 */
export default function ParkSeasonality({
  dossier,
  parkCode,
  totalAlerts,
}: {
  dossier: ParkDossier
  parkCode: string
  totalAlerts: number
}) {
  const maxMonth = Math.max(1, ...dossier.months.map((m) => m.total))
  const hasMonthly = dossier.months.some((m) => m.total > 0)

  if (totalAlerts === 0) return null

  return (
    <div className="grid gap-6 md:grid-cols-[1.4fr_1fr] md:items-start">
      <div>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
          <span className="uppercase tracking-wide">Posted by month</span>
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-0.5">
            {STACK_CATS.map((c) => (
              <span key={c.key} className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ background: c.color }} aria-hidden="true" />
                {c.label}
              </span>
            ))}
          </span>
        </div>

        {hasMonthly ? (
          <>
            <div
              className="grid h-24 items-end gap-1.5 border-b border-rule-strong pb-0"
              style={{ gridTemplateColumns: `repeat(${dossier.months.length}, minmax(0, 1fr))` }}
            >
              {dossier.months.map((m) => {
                const totalPct = m.total > 0 ? (m.total / maxMonth) * 100 : 0
                const label = `${monthShort(m.month)}: ${m.total} (${m.closure} closure, ${m.danger} danger, ${m.caution} caution, ${m.info} info)`
                const otherCount = Math.max(0, m.total - m.closure - m.danger - m.caution - m.info)
                return m.total > 0 ? (
                  <Link
                    key={m.month}
                    href={`/changes?park=${parkCode}&${monthRangeQuery(m.month)}`}
                    title={label}
                    aria-label={label}
                    className="group flex h-full flex-col justify-end no-underline"
                  >
                    <span
                      className="flex w-full flex-col justify-end overflow-hidden transition-opacity group-hover:opacity-80"
                      style={{ height: `${totalPct}%`, minHeight: '2px' }}
                    >
                      {STACK_CATS.map((c) => {
                        const v = m[c.key]
                        if (v <= 0) return null
                        return (
                          <span
                            key={c.key}
                            className="block w-full"
                            style={{ height: `${(v / m.total) * 100}%`, minHeight: '1.5px', background: c.color }}
                          />
                        )
                      })}
                      {otherCount > 0 && (
                        <span
                          className="block w-full"
                          style={{ height: `${(otherCount / m.total) * 100}%`, background: 'var(--cat-other)' }}
                        />
                      )}
                    </span>
                  </Link>
                ) : (
                  <span key={m.month} className="block h-0 w-full" aria-hidden="true" />
                )
              })}
            </div>
            <div
              className="mt-1 grid font-mono text-[0.65rem] text-ink-muted"
              style={{ gridTemplateColumns: `repeat(${dossier.months.length}, minmax(0, 1fr))` }}
            >
              {dossier.months.map((m) => (
                <span key={m.month} className="text-center">
                  {monthShort(m.month).slice(0, 1)}
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="py-5 text-xs text-ink-muted">No new alerts dated after record start.</p>
        )}
      </div>

      <div className="flex flex-col gap-4 border-t border-rule pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
        <dl className="grid grid-cols-3 gap-3 font-mono tabular">
          <div>
            <dt className="text-[0.68rem] uppercase text-ink-muted">Archived</dt>
            <dd className="mt-0.5 text-base font-semibold text-ink">{fmt(totalAlerts)}</dd>
          </div>
          <div>
            <dt className="text-[0.68rem] uppercase text-ink-muted">Closures</dt>
            <dd className="mt-0.5 text-base font-semibold text-ink">{fmt(dossier.categoryTotals.closure)}</dd>
          </div>
          <div>
            <dt className="text-[0.68rem] uppercase text-ink-muted">Closure / Danger</dt>
            <dd className="mt-0.5 text-base font-semibold text-ink">{dossier.severeShare}%</dd>
          </div>
        </dl>

        {dossier.topHazards.length > 0 && (
          <div className="border-t border-rule pt-3">
            <p className="mb-1.5 font-mono text-[0.68rem] uppercase tracking-wide text-ink-muted">
              Topics
            </p>
            <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1 text-xs">
              {dossier.topHazards.map((h) => (
                <Link
                  key={h.label}
                  href={`/changes?park=${parkCode}&q=${encodeURIComponent(h.search)}`}
                  className="inline-flex items-baseline gap-1 text-ink no-underline hover:underline"
                >
                  <span className="font-medium">{h.label}</span>
                  <span className="font-mono text-[0.7rem] text-ink-muted tabular">{h.count}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
