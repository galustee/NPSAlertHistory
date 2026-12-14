import Link from 'next/link'
import type { ParkDossier } from '@/lib/analytics'

const fmt = (n: number) => n.toLocaleString('en-US')

function monthShort(ym: string) {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

function monthRangeQuery(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `from=${ym}-01&to=${ym}-${String(lastDay).padStart(2, '0')}`
}

/**
 * Compact 1-year historical profile for an individual park page:
 * 12-month stacked seasonality bars + key metrics + top recurring hazards.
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
    <div className="grid gap-5 border border-rule bg-surface p-4 sm:p-5 md:grid-cols-[1.35fr_1fr] md:items-start">
      <div>
        <div className="mb-2 flex items-baseline justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
          <span className="uppercase tracking-wide">Monthly alerts</span>
          <span className="inline-flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 bg-[var(--cat-danger)]" aria-hidden="true" />
              closure/danger
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 bg-chart" aria-hidden="true" />
              other
            </span>
          </span>
        </div>

        {hasMonthly ? (
          <>
            <div
              className="grid h-20 items-end gap-1.5 border-b border-rule pb-1"
              style={{ gridTemplateColumns: `repeat(${dossier.months.length}, minmax(0, 1fr))` }}
            >
              {dossier.months.map((m) => {
                const totalPct = m.total > 0 ? Math.max(12, Math.round((m.total / maxMonth) * 100)) : 0
                const severePct = m.total > 0 ? Math.round((m.severe / m.total) * 100) : 0
                const label = `${monthShort(m.month)}: ${m.total} (${m.severe} closure/danger)`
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
                      style={{ height: `${totalPct}%` }}
                    >
                      {m.severe > 0 && (
                        <span
                          className="block w-full bg-[var(--cat-danger)]"
                          style={{ height: `${Math.max(18, severePct)}%` }}
                        />
                      )}
                      {m.total - m.severe > 0 && (
                        <span className="block flex-1 w-full bg-chart" />
                      )}
                    </span>
                  </Link>
                ) : (
                  <span key={m.month} className="block h-px w-full bg-rule/50" />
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

      <div className="flex flex-col gap-3 border-t border-rule pt-3 md:border-l md:border-t-0 md:pl-5 md:pt-0">
        <dl className="grid grid-cols-3 gap-2 font-mono tabular">
          <div>
            <dt className="text-[0.68rem] uppercase text-ink-muted">Versions</dt>
            <dd className="mt-0.5 text-base font-semibold text-ink">{fmt(dossier.totalVersions)}</dd>
          </div>
          <div>
            <dt className="text-[0.68rem] uppercase text-ink-muted">Ver/alert</dt>
            <dd className="mt-0.5 text-base font-semibold text-ink">{dossier.versionsPerAlert.toFixed(1)}×</dd>
          </div>
          <div>
            <dt className="text-[0.68rem] uppercase text-ink-muted">Severe</dt>
            <dd className="mt-0.5 text-base font-semibold text-ink">{dossier.severeShare}%</dd>
          </div>
        </dl>

        {dossier.topHazards.length > 0 && (
          <div className="border-t border-rule/80 pt-3">
            <p className="mb-1.5 font-mono text-[0.68rem] uppercase tracking-wide text-ink-muted">
              Recurring hazards
            </p>
            <div className="flex flex-wrap gap-1.5">
              {dossier.topHazards.map((h) => (
                <Link
                  key={h.label}
                  href={`/changes?park=${parkCode}&q=${encodeURIComponent(h.search)}`}
                  className="inline-flex items-center gap-1.5 border border-rule bg-paper px-2 py-0.5 text-xs text-ink no-underline transition-colors hover:border-rule-strong hover:bg-paper-raised"
                >
                  <span>{h.label}</span>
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
