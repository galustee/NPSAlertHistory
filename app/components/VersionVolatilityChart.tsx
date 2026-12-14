'use client'

import { useState } from 'react'
import type { VersionBin } from '@/lib/insights'

const fmt = (n: number) => n.toLocaleString('en-US')

/**
 * Two-tier version volatility chart:
 * - Tier 1: Full-width 100% strip comparing never-edited (1 version) vs edited (2+ versions).
 * - Tier 2: Horizontal bar chart of edited alerts only (2, 3–5, 6–10, 11–20, 21–50, 51+)
 *   with Linear / Log toggle so heavy-tail volatility stays readable.
 */
export default function VersionVolatilityChart({ histogram, totalAlerts }: { histogram: VersionBin[]; totalAlerts: number }) {
  const [logScale, setLogScale] = useState(false)

  const once = histogram[0]?.alerts ?? 0
  const editedBins = histogram.slice(1)
  const editedTotal = editedBins.reduce((sum, b) => sum + b.alerts, 0)
  const denom = Math.max(1, totalAlerts)
  const oncePct = Math.round((once / denom) * 100)
  const editedPct = 100 - oncePct

  const editedMax = Math.max(1, ...editedBins.map((b) => b.alerts))
  const barPct = (v: number) => {
    if (v === 0) return 0
    if (logScale) {
      return (Math.log10(v + 1) / Math.log10(editedMax + 1)) * 86
    }
    return (v / editedMax) * 86
  }

  return (
    <div className="max-w-3xl border border-rule bg-surface p-4 sm:p-5">
      {/* Tier 1: Never edited vs Edited 100% strip */}
      <div>
        <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-xs">
          <span className="font-semibold text-ink">
            Never edited (1 version): <span className="tabular">{fmt(once)}</span> ({oncePct}%)
          </span>
          <span className="font-semibold text-ink">
            Edited at least once (2+): <span className="tabular">{fmt(editedTotal)}</span> ({editedPct}%)
          </span>
        </div>
        <div className="flex h-5 w-full overflow-hidden border border-rule bg-paper" aria-hidden="true">
          <div style={{ width: `${(once / denom) * 100}%` }} className="h-full bg-paper-raised" />
          <div style={{ width: `${(editedTotal / denom) * 100}%` }} className="h-full bg-band" />
        </div>
      </div>

      {/* Tier 2: Breakdown of edited alerts only */}
      <div className="mt-5 border-t border-rule pt-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Distribution of edited alerts ({fmt(editedTotal)})
          </p>
          <div role="group" aria-label="Bar scale" className="inline-flex border border-rule bg-paper text-xs">
            <button
              type="button"
              aria-pressed={!logScale}
              onClick={() => setLogScale(false)}
              className={`cursor-pointer px-2 py-0.5 font-medium transition-colors ${
                !logScale ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Linear
            </button>
            <button
              type="button"
              aria-pressed={logScale}
              onClick={() => setLogScale(true)}
              className={`cursor-pointer border-l border-rule px-2 py-0.5 font-medium transition-colors ${
                logScale ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Log
            </button>
          </div>
        </div>

        <table className="w-full text-sm tabular">
          <thead className="sr-only">
            <tr>
              <th scope="col">Versions</th>
              <th scope="col">Alerts</th>
            </tr>
          </thead>
          <tbody>
            {editedBins.map((b) => (
              <tr key={b.label}>
                <th scope="row" className="w-16 py-1.5 pr-3 text-right font-normal text-ink-muted">
                  {b.label}
                </th>
                <td className="py-1.5">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="h-4 bg-band transition-all"
                      style={{ width: `${barPct(b.alerts)}%`, minWidth: b.alerts ? 4 : 0 }}
                    />
                    <span className="font-medium">{fmt(b.alerts)}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-ink-muted">
          Versions per edited alert, left; number of alerts, right{logScale ? ' (logarithmic bar scale)' : ''}.
        </p>
      </div>
    </div>
  )
}
