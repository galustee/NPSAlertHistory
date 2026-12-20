'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { LatSeasonalityData } from '@/lib/data-science'

const SEASONAL_CORE = ['Snow', 'Ice', 'Fire', 'Smoke', 'Heat', 'Flooding']

function monthShort(ym: string) {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

/**
 * Spacious Latitude Band × Month seasonal grid. Defaults to the 6 clearest
 * weather/nature hazards (3×2) so non-seasonal hazards like pipe breaks and
 * road construction don't dilute the north-to-south seasonal pattern.
 */
export default function LatSeasonalityChart({ data }: { data: LatSeasonalityData }) {
  const [scale, setScale] = useState<'global' | 'panel'>('panel')
  const [showAll, setShowAll] = useState(false)

  const corePanels = useMemo(() => {
    const byLabel = new Map(data.panels.map((p) => [p.label, p]))
    const picked = SEASONAL_CORE.map((name) => byLabel.get(name)).filter(
      (p): p is NonNullable<typeof p> => p !== undefined
    )
    return picked.length >= 3 ? picked : data.panels.slice(0, 6)
  }, [data.panels])

  const hasMore = data.panels.length > corePanels.length
  const shownPanels = showAll ? data.panels : corePanels

  if (data.bands.length === 0 || shownPanels.length === 0) {
    return (
      <div className="border border-rule bg-surface p-5 text-sm text-ink-muted">
        Not enough geolocated park alerts to plot latitude seasonality.
      </div>
    )
  }

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs text-ink-muted tabular">
          % of parks in each latitude band mentioning the hazard that month
        </span>

        <div className="flex flex-wrap items-center gap-2">
          {hasMore && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="cursor-pointer border border-rule bg-paper px-2.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-rule-strong hover:text-ink"
            >
              {showAll ? 'Weather only (6)' : `All (${data.panels.length})`}
            </button>
          )}
          <div role="group" aria-label="Latitude heatmap color scale" className="inline-flex border border-rule bg-paper text-xs">
            <button
              type="button"
              aria-pressed={scale === 'panel'}
              onClick={() => setScale('panel')}
              className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${
                scale === 'panel' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Own peak
            </button>
            <button
              type="button"
              aria-pressed={scale === 'global'}
              onClick={() => setScale('global')}
              className={`cursor-pointer border-l border-rule px-2.5 py-1 font-medium transition-colors ${
                scale === 'global' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Same scale
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shownPanels.map((panel) => {
          const denom = scale === 'global' ? Math.max(0.01, data.maxGlobalPrevalence) : Math.max(0.01, panel.maxPrevalence)
          const peakPct = Math.round(panel.maxPrevalence * 100)
          return (
            <div key={panel.label} className="min-w-0 border-t border-rule pt-3">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <Link
                  href={`/search?q=${encodeURIComponent(panel.search)}`}
                  className="truncate text-sm font-semibold no-underline hover:underline"
                >
                  {panel.label}
                </Link>
                <span className="shrink-0 font-mono text-[0.7rem] text-ink-muted tabular">
                  peak {peakPct}% · {panel.totalAlerts}
                </span>
              </div>

              <div
                className="grid items-center gap-y-[2px] font-mono text-[0.65rem] tabular"
                style={{ gridTemplateColumns: `58px repeat(${data.months.length}, minmax(0, 1fr))` }}
                role="table"
                aria-label={`${panel.label} alerts by latitude band and month`}
              >
                {data.bands.map((band, bi) => (
                  <div key={band.key} className="contents" role="row">
                    <div
                      role="rowheader"
                      className="whitespace-nowrap pr-2 text-left text-[0.62rem] text-ink-muted"
                      title={`${band.label} (${band.parkCount} parks)`}
                    >
                      {band.label.replace(/\s*\(FL\/HI\)/, '').replace(/\s*\(AK\)/, ' AK')}
                    </div>
                    {data.months.map((m, mi) => {
                      const prev = panel.prevalence[bi][mi]
                      const pCnt = panel.parkCounts[bi][mi]
                      const aCnt = panel.alertCounts[bi][mi]
                      const ratio = prev / denom
                      const bg =
                        pCnt > 0
                          ? `color-mix(in oklab, var(--chart) ${Math.round(16 + Math.min(1, ratio) * 80)}%, var(--surface))`
                          : 'var(--paper)'
                      return (
                        <div
                          key={m}
                          role="cell"
                          className="h-5 border-r border-surface last:border-r-0"
                          style={{ background: bg }}
                          title={`${panel.label} · ${band.label} · ${monthShort(m)}: ${pCnt} of ${band.parkCount} parks (${Math.round(prev * 100)}%, ${aCnt} alerts)`}
                        />
                      )
                    })}
                  </div>
                ))}
                <div className="contents" aria-hidden="true">
                  <div />
                  {data.months.map((m, mi) => {
                    const showTick = mi === 0 || mi === 3 || mi === 6 || mi === 9 || mi === data.months.length - 1
                    return (
                      <div key={m} className="pt-1 text-center text-[0.6rem] text-ink-muted">
                        {showTick ? monthShort(m) : ''}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2.5 font-mono text-[0.7rem] text-ink-muted">
        <span>North (top) → South (bottom) · {data.parksMapped} parks mapped across {data.bands.length} bands</span>
        <span className="inline-flex items-center gap-1.5">
          <span>0%</span>
          {[0.25, 0.55, 0.85, 1].map((f) => (
            <span
              key={f}
              className="inline-block h-2.5 w-3 border border-surface"
              style={{ background: `color-mix(in oklab, var(--chart) ${Math.round(16 + f * 80)}%, var(--surface))` }}
            />
          ))}
          <span className="tabular">
            {scale === 'global' ? `${Math.round(data.maxGlobalPrevalence * 100)}%` : 'each peak'}
          </span>
        </span>
      </div>
    </div>
  )
}
