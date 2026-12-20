'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { LatSeasonalityData } from '@/lib/data-science'

function monthShort(ym: string) {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

/**
 * Small-multiples Latitude Band × Month hazard heatmap.
 * Normalizes each cell by distinct parks hit / total mapped parks in that band,
 * eliminating East Coast dot overlap and population/density skew.
 */
export default function LatSeasonalityChart({ data }: { data: LatSeasonalityData }) {
  const [scale, setScale] = useState<'global' | 'panel'>('panel')

  const shownPanels = useMemo(() => data.panels.slice(0, 8), [data.panels])

  if (data.bands.length === 0 || shownPanels.length === 0) {
    return (
      <div className="border border-rule bg-surface p-5 text-sm text-ink-muted">
        Not enough geolocated park alerts to plot latitude seasonality.
      </div>
    )
  }

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs text-ink-muted tabular">
          {data.parksMapped} mapped parks across {data.bands.length} latitude bands · % of band parks mentioning hazard
        </span>
        <div role="group" aria-label="Latitude heatmap color scale" className="inline-flex border border-rule bg-paper text-xs">
          <button
            type="button"
            aria-pressed={scale === 'panel'}
            onClick={() => setScale('panel')}
            className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${
              scale === 'panel' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Per hazard
          </button>
          <button
            type="button"
            aria-pressed={scale === 'global'}
            onClick={() => setScale('global')}
            className={`cursor-pointer border-l border-rule px-2.5 py-1 font-medium transition-colors ${
              scale === 'global' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Shared scale
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {shownPanels.map((panel) => {
          const denom = scale === 'global' ? Math.max(0.01, data.maxGlobalPrevalence) : Math.max(0.01, panel.maxPrevalence)
          return (
            <div key={panel.label} className="min-w-0 border-t border-rule pt-2.5">
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <Link
                  href={`/search?q=${encodeURIComponent(panel.search)}`}
                  className="truncate text-sm font-semibold no-underline hover:underline"
                >
                  {panel.label}
                </Link>
                <span className="shrink-0 font-mono text-[0.68rem] text-ink-muted tabular">
                  n={panel.totalAlerts}
                </span>
              </div>

              <div
                className="grid items-center gap-y-[2px] font-mono text-[0.62rem] tabular"
                style={{ gridTemplateColumns: `54px repeat(${data.months.length}, minmax(0, 1fr))` }}
                role="table"
                aria-label={`${panel.label} alerts by latitude band and month`}
              >
                {data.bands.map((band, bi) => (
                  <div key={band.key} className="contents" role="row">
                    <div
                      role="rowheader"
                      className="whitespace-nowrap pr-1.5 text-left text-[0.6rem] text-ink-muted"
                      title={`${band.label} (${band.parkCount} parks)`}
                    >
                      {band.label.replace(/\s*\(.*\)/, '')}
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
                          className="h-4 border-r border-surface last:border-r-0"
                          style={{ background: bg }}
                          title={`${panel.label} · ${band.label} · ${monthShort(m)}: ${pCnt}/${band.parkCount} parks (${Math.round(prev * 100)}%, ${aCnt} alerts)`}
                        />
                      )
                    })}
                  </div>
                ))}
                <div className="contents" aria-hidden="true">
                  <div />
                  {data.months.map((m, mi) => (
                    <div key={m} className="pt-0.5 text-center text-[0.58rem] text-ink-muted">
                      {mi % 3 === 0 || mi === data.months.length - 1 ? monthShort(m).slice(0, 1) : ''}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2.5 font-mono text-[0.7rem] text-ink-muted">
        <span>North (top) → South (bottom) · Each cell = distinct parks mentioning hazard ÷ parks in band</span>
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
            {scale === 'global' ? `${Math.round(data.maxGlobalPrevalence * 100)}%` : 'panel peak'}
          </span>
        </span>
      </div>
    </div>
  )
}
