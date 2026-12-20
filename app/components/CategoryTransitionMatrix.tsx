'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { CategoryTransitionSummary, MainCategory } from '@/lib/analytics'
import { alertPath, parkPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'

const fmt = (n: number) => n.toLocaleString('en-US')

const LABEL: Record<MainCategory, string> = {
  info: 'Info',
  caution: 'Caution',
  danger: 'Danger',
  closure: 'Closure',
}

/**
 * 4×4 Origin -> Destination category transition matrix using a colorblind-safe
 * diverging palette (vermilion escalations vs steel-blue downgrades), with a
 * Counts / Row % toggle and direct #vN diff links.
 */
export default function CategoryTransitionMatrix({
  transitions,
}: {
  transitions: CategoryTransitionSummary
}) {
  const { order, counts, examples, escalations, downgrades, totalTransitions } = transitions
  const [mode, setMode] = useState<'count' | 'rowPct'>('count')

  const defaultKey = useMemo(() => {
    let bestKey: string | null = null
    let bestCount = 0
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        if (counts[i][j] > bestCount) {
          bestCount = counts[i][j]
          bestKey = `${order[i]}->${order[j]}`
        }
      }
    }
    if (bestKey) return bestKey
    for (let i = 0; i < order.length; i++) {
      for (let j = 0; j < order.length; j++) {
        if (i !== j && counts[i][j] > bestCount) {
          bestCount = counts[i][j]
          bestKey = `${order[i]}->${order[j]}`
        }
      }
    }
    return bestKey
  }, [order, counts])

  const [selectedKey, setSelectedKey] = useState<string | null>(defaultKey)

  const rowTotals = useMemo(
    () => counts.map((row, i) => row.reduce((sum, v, j) => (i === j ? sum : sum + v), 0)),
    [counts]
  )

  const maxCell = useMemo(
    () => Math.max(1, ...counts.flatMap((row, i) => row.filter((_, j) => i !== j))),
    [counts]
  )

  if (totalTransitions === 0) {
    return (
      <div className="border border-rule bg-surface p-5 text-sm text-ink-muted">
        No category changes recorded yet.
      </div>
    )
  }

  const escPct = Math.round((escalations / totalTransitions) * 100)
  const downPct = 100 - escPct

  let topFrom: MainCategory | null = null
  let topTo: MainCategory | null = null
  let topCount = 0
  for (let i = 0; i < order.length; i++) {
    for (let j = 0; j < order.length; j++) {
      if (i !== j && counts[i][j] > topCount) {
        topCount = counts[i][j]
        topFrom = order[i]
        topTo = order[j]
      }
    }
  }

  const activeExamples = selectedKey ? examples[selectedKey] ?? [] : []
  const [selFrom, selTo] = selectedKey ? (selectedKey.split('->') as [MainCategory, MainCategory]) : [null, null]

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <p className="mb-4 text-sm text-ink">
        <strong className="font-semibold tabular" style={{ color: 'var(--viz-down)' }}>
          {fmt(downgrades)}
        </strong>{' '}
        {downgrades === 1 ? 'downgrade' : 'downgrades'} ({downPct}%) vs{' '}
        <strong className="font-semibold tabular" style={{ color: 'var(--viz-up)' }}>
          {fmt(escalations)}
        </strong>{' '}
        {escalations === 1 ? 'escalation' : 'escalations'} ({escPct}%).
        {topFrom && topTo && (
          <>
            {' '}
            Most common: <span className="font-medium">{LABEL[topFrom]} → {LABEL[topTo]}</span> ({fmt(topCount)}).
          </>
        )}
      </p>

      <div className="grid gap-5 lg:grid-cols-[1.05fr_1.2fr] lg:items-start">
      <div>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="font-mono text-xs text-ink-muted">
            Click a cell to inspect edits
          </div>
          <div role="group" aria-label="Matrix value display" className="inline-flex border border-rule bg-paper text-[0.72rem]">
            <button
              type="button"
              aria-pressed={mode === 'count'}
              onClick={() => setMode('count')}
              className={`cursor-pointer px-2 py-0.5 font-medium transition-colors ${
                mode === 'count' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Counts
            </button>
            <button
              type="button"
              aria-pressed={mode === 'rowPct'}
              onClick={() => setMode('rowPct')}
              className={`cursor-pointer border-l border-rule px-2 py-0.5 font-medium transition-colors ${
                mode === 'rowPct' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Row %
            </button>
          </div>
        </div>

        {/* Compact directional balance bar */}
        <div className="mb-3 flex h-1.5 w-full overflow-hidden bg-paper-raised" aria-hidden="true">
          <span className="h-full" style={{ width: `${escPct}%`, background: 'var(--viz-up)' }} />
          <span className="h-full" style={{ width: `${downPct}%`, background: 'var(--viz-down)' }} />
        </div>

        <table className="w-full border-collapse text-center font-mono text-xs tabular">
          <thead>
            <tr>
              <th scope="col" className="py-1.5 pr-2 text-left text-[0.68rem] font-normal text-ink-muted">
                From \ To
              </th>
              {order.map((col) => (
                <th key={col} scope="col" className="w-[19%] py-1.5 font-medium text-ink-muted">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 shrink-0" style={{ background: `var(--cat-${col})` }} aria-hidden="true" />
                    {LABEL[col]}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {order.map((rowCat, i) => {
              const rTotal = rowTotals[i]
              return (
                <tr key={rowCat}>
                  <th scope="row" className="whitespace-nowrap py-2 pr-2 text-left font-medium text-ink-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 shrink-0" style={{ background: `var(--cat-${rowCat})` }} aria-hidden="true" />
                      {LABEL[rowCat]}
                    </span>
                  </th>
                  {order.map((colCat, j) => {
                    const v = counts[i][j]
                    const key = `${rowCat}->${colCat}`
                    const isSel = selectedKey === key
                    if (i === j) {
                      return (
                        <td key={colCat} className="border border-rule/60 bg-paper/60 py-2.5 text-ink-muted/45">
                          —
                        </td>
                      )
                    }
                    const isEsc = j > i
                    const share = mode === 'count' ? v / maxCell : rTotal > 0 ? v / rTotal : 0
                    const baseColor = isEsc ? 'var(--viz-up)' : 'var(--viz-down)'
                    const inkStrong = isEsc ? 'var(--viz-up-ink)' : 'var(--viz-down-ink)'
                    const bg =
                      v > 0
                        ? `color-mix(in oklab, ${baseColor} ${Math.round(14 + share * 76)}%, var(--surface))`
                        : 'var(--surface)'
                    const color = v > 0 && share > 0.52 ? inkStrong : v > 0 ? 'var(--ink)' : 'var(--ink-muted)'
                    const displayVal = mode === 'count' ? fmt(v) : rTotal > 0 ? `${Math.round((v / rTotal) * 100)}%` : '0%'
                    return (
                      <td
                        key={colCat}
                        className="border border-rule/60 p-0"
                        style={{ background: bg, color }}
                      >
                        {v > 0 ? (
                          <button
                            type="button"
                            onClick={() => setSelectedKey(key)}
                            className={`block w-full cursor-pointer py-2.5 font-semibold text-inherit ${
                              isSel ? 'outline outline-2 -outline-offset-2 outline-rule-strong' : 'hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-band-accent'
                            }`}
                            aria-label={`${LABEL[rowCat]} to ${LABEL[colCat]}: ${v} (${rTotal > 0 ? Math.round((v / rTotal) * 100) : 0}% of ${LABEL[rowCat]} changes)`}
                          >
                            {displayVal}
                          </button>
                        ) : (
                          <span className="block py-2.5 opacity-35">{mode === 'count' ? '0' : '0%'}</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>

        <p className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.68rem] text-ink-muted">
          <span className="inline-flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2" style={{ background: 'var(--viz-up)' }} aria-hidden="true" />
              Escalation (upper right)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2" style={{ background: 'var(--viz-down)' }} aria-hidden="true" />
              Downgrade (lower left)
            </span>
          </span>
        </p>
      </div>

      {/* Selected transition examples */}
      <div className="border-t border-rule pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
        {selFrom && selTo && activeExamples.length > 0 ? (
          <>
            <div className="mb-2.5 flex items-baseline justify-between gap-2">
              <p className="font-mono text-xs font-semibold text-ink">
                {LABEL[selFrom]} → {LABEL[selTo]}
              </p>
              <span
                className="font-mono text-[0.7rem] font-medium"
                style={{ color: order.indexOf(selTo) > order.indexOf(selFrom) ? 'var(--viz-up)' : 'var(--viz-down)' }}
              >
                {order.indexOf(selTo) > order.indexOf(selFrom) ? 'Escalation' : 'Downgrade'}
              </span>
            </div>
            <ul className="divide-y divide-rule border border-rule bg-paper/35 text-sm">
              {activeExamples.map((ex) => (
                <li key={`${ex.parkCode}-${ex.npsAlertId}-v${ex.versionNumber}`} className="px-3 py-2">
                  <Link
                    href={`${alertPath(ex.parkCode, ex.npsAlertId, ex.title)}#v${ex.versionNumber}`}
                    className="block truncate text-[0.85rem] font-medium no-underline hover:underline"
                  >
                    {ex.title}
                  </Link>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono text-[0.7rem] text-ink-muted tabular">
                    <Link href={parkPath(ex.parkCode)} className="font-sans text-ink-muted no-underline hover:text-ink hover:underline">
                      {ex.parkName}
                    </Link>
                    <span aria-hidden="true">·</span>
                    <span>v{ex.versionNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatInstantDay(ex.seenAt)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-xs text-ink-muted">Select a transition cell to inspect diffs.</p>
        )}
      </div>
    </div>
    </div>
  )
}
